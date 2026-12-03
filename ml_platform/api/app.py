"""Production-hardened FastAPI ML inference service (fail-closed auth, bounded reads, non-blocking pool)."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import hmac
import json
import logging
import os
from pathlib import Path
import time
import uuid
from typing import Any, Dict, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

try:
    from ..architectures import HierarchicalModelRouter
    from ..env_inspector import (
        canonical_crop_slug,
        detect_hardware_resources,
        load_ml_config,
        resolve_ml_paths,
    )
    from ..localization_severity import (
        compute_severity_from_segmentation_mask,
        predict_localization,
    )
    from ..monitoring import ProductionMonitor
    from ..quality_gate import validate_upload_bytes
    from ..seasonal_risk import predict_seasonal_environmental_risk
    from .schemas import HealthResponse, SeasonalRiskRequest, StandardPredictionResponse
except ImportError:  # pragma: no cover
    from ml_platform.architectures import HierarchicalModelRouter
    from ml_platform.env_inspector import (
        canonical_crop_slug,
        detect_hardware_resources,
        load_ml_config,
        resolve_ml_paths,
    )
    from ml_platform.localization_severity import (
        compute_severity_from_segmentation_mask,
        predict_localization,
    )
    from ml_platform.monitoring import ProductionMonitor
    from ml_platform.quality_gate import validate_upload_bytes
    from ml_platform.seasonal_risk import predict_seasonal_environmental_risk
    from ml_platform.api.schemas import HealthResponse, SeasonalRiskRequest, StandardPredictionResponse


logger = logging.getLogger("agrimate.ml_api")


async def _read_bounded_upload(upload: UploadFile, max_bytes: int) -> bytes:
    """Stream upload chunks up to max_bytes + 1 without buffering giant payloads into RAM."""
    chunks = []
    total = 0
    chunk_size = 65536
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded image exceeds maximum allowed size ({round(max_bytes / (1024 * 1024), 1)} MB).",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def create_app(
    config_path: Optional[Path] = None,
    models_root_override: Optional[Path] = None,
    environment_override: Optional[str] = None,
    request_timeout_override: Optional[float] = None,
) -> FastAPI:
    cfg = load_ml_config(config_path)
    paths = resolve_ml_paths(cfg, config_path)
    models_root = models_root_override or paths["models_root"]
    q_cfg = dict(cfg.get("quality_gate", {}))
    s_cfg = cfg.get("serving", {})
    dataset_version = str(cfg.get("project", {}).get("version", "1.0.0"))
    rate_limit_rule = str(s_cfg.get("rate_limit", "60/minute"))
    env_mode = (environment_override or os.environ.get("AGRIMATE_ENV") or s_cfg.get("environment", "development")).strip().lower()
    req_timeout = float(request_timeout_override if request_timeout_override is not None else os.environ.get("ML_INFERENCE_TIMEOUT_SEC", s_cfg.get("request_timeout_seconds", 15.0)))
    max_workers = max(1, int(os.environ.get("ML_MAX_WORKERS", s_cfg.get("max_concurrent_inferences", 2))))
    max_upload_bytes = int(float(q_cfg.get("max_upload_mb", 10.0)) * 1024 * 1024)
    q_cfg["max_image_pixels"] = int(s_cfg.get("max_image_pixels", 25_000_000))

    crop_aliases = cfg.get("models", {}).get("crop_aliases", {})
    router = HierarchicalModelRouter(models_root=models_root, quality_cfg=q_cfg, crop_aliases=crop_aliases)
    monitor = ProductionMonitor(models_root / "monitoring")
    hw = detect_hardware_resources(models_root)
    executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="agrimate-ml")
    concurrency_sem = asyncio.Semaphore(max_workers)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            yield
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

    limiter = Limiter(key_func=get_remote_address, default_limits=[rate_limit_rule])
    app = FastAPI(
        title="AgriMate Indian Agricultural ML Service",
        version="1.0.0",
        description="Security-hardened, quality-gated, non-blocking hierarchical agricultural ML inference API.",
        lifespan=lifespan,
    )
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    cond_type_lookup: Dict[str, str] = {}
    for reg_key in ("disease_registry", "pest_registry", "deficiency_registry"):
        reg_p = paths.get(reg_key)
        if reg_p and reg_p.exists():
            try:
                data = json.loads(reg_p.read_text(encoding="utf-8"))
                for item in data.get("conditions", data.get("pests", [])):
                    cond_type_lookup[item["condition_name"].lower()] = item["condition_category"]
                    cond_type_lookup[item["condition_id"].lower()] = item["condition_category"]
            except Exception:
                pass

    def _current_api_key() -> str:
        return os.environ.get("ML_API_KEY", "").strip()

    def verify_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
        expected = _current_api_key()
        require_key = env_mode == "production" or bool(s_cfg.get("require_api_key", False))
        if not expected:
            if require_key:
                raise HTTPException(
                    status_code=503,
                    detail="Service misconfigured: ML_API_KEY is required in production mode.",
                )
            return  # Explicit development-only unauthenticated access
        if not x_api_key or not hmac.compare_digest(x_api_key, expected):
            raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")

    def verify_internal_test_key(x_internal_test_key: Optional[str] = Header(default=None)) -> None:
        expected = os.environ.get("ML_INTERNAL_TEST_KEY", "").strip()
        if not expected or not x_internal_test_key or not hmac.compare_digest(x_internal_test_key, expected):
            raise HTTPException(status_code=403, detail="Internal quality-bypass route disabled or unauthorized.")

    def _resolve_req_id(incoming: Optional[str]) -> str:
        if incoming and 4 <= len(incoming.strip()) <= 64:
            safe = "".join(ch for ch in incoming.strip() if ch.isalnum() or ch in "-_")
            if safe:
                return safe
        return f"AGR-REQ-{uuid.uuid4().hex[:10].upper()}"

    def _reply(status_code: int, model_obj: StandardPredictionResponse, req_id: str) -> JSONResponse:
        payload = model_obj.model_dump()
        monitor.record_prediction(payload)
        logger.info(
            "req=%s status=%s code=%d pred=%s lat_ms=%s",
            req_id,
            payload["status"],
            status_code,
            payload["prediction_status"],
            payload["latency_ms"],
        )
        return JSONResponse(status_code=status_code, content=payload, headers={"X-Request-Id": req_id})

    async def _run_off_loop(fn, *args):
        loop = asyncio.get_running_loop()
        async with concurrency_sem:
            return await asyncio.wait_for(loop.run_in_executor(executor, fn, *args), timeout=req_timeout)

    def _read_registry() -> Dict[str, Any]:
        rp = models_root / "registry.json"
        if not rp.exists():
            return {"active": {}, "history": {}}
        return json.loads(rp.read_text(encoding="utf-8"))

    @app.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        return HealthResponse(
            status="ok" if not (env_mode == "production" and not _current_api_key()) else "misconfigured_missing_api_key",
            environment=env_mode,
            api_key_configured=bool(_current_api_key()),
            device=hw["recommended_device"],
            models_loaded=router.list_available_crop_models(),
            telemetry_summary=monitor.summarize_telemetry(),
        )

    @app.get("/models", dependencies=[Depends(verify_api_key)])
    def list_models() -> Dict[str, Any]:
        return {
            "available_weights": router.list_available_crop_models(),
            "registry": _read_registry().get("active", {}),
            "dataset_version": dataset_version,
        }

    @app.get("/models/{crop}", dependencies=[Depends(verify_api_key)])
    def get_crop_model(crop: str) -> Dict[str, Any]:
        slug = canonical_crop_slug(crop, aliases=crop_aliases)
        bundle_dir = models_root / "disease_classifiers" / slug
        meta_path = bundle_dir / "metadata.json"
        if not meta_path.exists():
            raise HTTPException(status_code=404, detail=f"No validated model trained for crop '{crop}'.")
        return json.loads(meta_path.read_text(encoding="utf-8"))

    async def _execute_diagnosis(
        request: Request,
        image: UploadFile,
        crop_hint: Optional[str],
        allow_quality_bypass: bool = False,
        stage_mode: str = "complete",
    ) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        t0 = time.perf_counter()
        raw_bytes = await _read_bounded_upload(image, max_bytes=max_upload_bytes)

        try:
            def _decode_and_gate():
                return validate_upload_bytes(raw_bytes, cfg=q_cfg)

            img, q = await _run_off_loop(_decode_and_gate)
        except asyncio.TimeoutError:
            return _reply(
                504,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="timeout",
                    prediction_status="Inference timeout",
                    image_quality="Unknown",
                    model_version="timeout",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error="Image validation timed out cleanly.",
                ),
                req_id,
            )

        if img is None:
            return _reply(
                400,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="rejected",
                    prediction_status=q["quality_status"],
                    image_quality=q["quality_status"],
                    quality_details=q,
                    supported_class_status="rejected_invalid_input",
                    model_version="quality-gate-v1",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error=q["issues"][0] if q["issues"] else "Invalid or unsupported image.",
                ),
                req_id,
            )

        if not allow_quality_bypass and not q["suitable"]:
            return _reply(
                422,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="rejected",
                    prediction_status=q["quality_status"],
                    image_quality=q["quality_status"],
                    quality_details=q,
                    supported_class_status="rejected_quality_gate",
                    model_version="quality-gate-v1",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error=q["issues"][0] if q["issues"] else "Image failed field quality checks.",
                ),
                req_id,
            )

        loc_info = predict_localization()

        if stage_mode == "severity":
            sev = compute_severity_from_segmentation_mask(None)
            return _reply(
                200,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="completed",
                    prediction_status=sev["severity_status"],
                    image_quality=q["quality_status"],
                    quality_details=q,
                    severity=sev["severity"],
                    severity_status=sev["severity_status"],
                    affected_area_pct=sev["affected_area_pct"],
                    localization_status=loc_info["localization_status"],
                    supported_class_status="severity_unavailable",
                    model_version="severity-seg-unavailable",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    limitations=[sev["message"]],
                ),
                req_id,
            )

        try:
            def _infer():
                if stage_mode == "crop":
                    st = router._predict_bundle("crop_classifier", models_root / "crop_classifier", img, is_crop_stage=True)
                    return {"stage": "crop", "data": st}
                return {"stage": "complete", "data": router.predict(img, crop_hint=crop_hint, skip_quality=True)}

            out_wrap = await _run_off_loop(_infer)
        except asyncio.TimeoutError:
            return _reply(
                504,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="timeout",
                    prediction_status="Inference timeout",
                    image_quality=q["quality_status"],
                    quality_details=q,
                    supported_class_status="timeout",
                    model_version="timeout",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error=f"Inference exceeded {req_timeout}s concurrency timeout.",
                ),
                req_id,
            )

        if out_wrap["stage"] == "crop":
            st = out_wrap["data"]
            if not st["available"]:
                return _reply(
                    503,
                    StandardPredictionResponse(
                        request_id=req_id,
                        status="model_unavailable",
                        prediction_status="Model unavailable",
                        image_quality=q["quality_status"],
                        quality_details=q,
                        localization_status=loc_info["localization_status"],
                        supported_class_status="untrained",
                        model_version="unavailable",
                        dataset_version=dataset_version,
                        latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                        error=st.get("load_error") or "Crop identification weights are unavailable locally.",
                    ),
                    req_id,
                )
            crop_val = "unknown" if st["ood_rejected"] else st["label"]
            return _reply(
                200,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="completed",
                    prediction_status=st["status_label"],
                    crop=crop_val,
                    crop_confidence=st["confidence"],
                    confidence=st["confidence"],
                    top3=st.get("top3", []),
                    evidence_tier=st.get("evidence_tier"),
                    image_quality=q["quality_status"],
                    quality_details=q,
                    localization_status=loc_info["localization_status"],
                    expert_review_required=st["expert_verification_required"],
                    supported_class_status="unsupported" if st["ood_rejected"] else "supported",
                    model_version="crop-classifier-v1",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    limitations=["Crop identification alone does not diagnose plant disease."],
                ),
                req_id,
            )

        out = out_wrap["data"]
        if out["status"] == "model_unavailable":
            return _reply(
                503,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="model_unavailable",
                    prediction_status=out["prediction_status"],
                    crop=out.get("crop"),
                    crop_confidence=out.get("crop_confidence"),
                    image_quality=q["quality_status"],
                    quality_details=q,
                    localization_status=loc_info["localization_status"],
                    supported_class_status="unsupported_or_untrained",
                    model_version="unavailable",
                    dataset_version=dataset_version,
                    latency_ms=out["latency_ms"],
                    error=out.get("message", "Requested model weights unavailable."),
                ),
                req_id,
            )

        cond = out.get("predicted_condition")
        cond_type = cond_type_lookup.get((cond or "").lower(), "unknown" if cond in {"unknown", "unknown_or_unsupported", None} else "plant_health_condition")
        if cond and "healthy" in cond.lower():
            cond_type = "healthy"
            sev_block = {
                "severity": "Healthy",
                "severity_status": "healthy_baseline",
                "affected_area_pct": 0.0,
                "message": "Healthy baseline leaf appearance; monitor routinely.",
            }
        else:
            sev_block = compute_severity_from_segmentation_mask(None)

        return _reply(
            200,
            StandardPredictionResponse(
                request_id=req_id,
                status="completed",
                prediction_status=out["prediction_status"],
                evidence_tier=out.get("evidence_tier"),
                crop=out.get("crop"),
                crop_confidence=out.get("crop_confidence"),
                condition_type=cond_type,
                predicted_condition=cond,
                confidence=out.get("confidence"),
                top3=out.get("top3", []),
                image_quality=q["quality_status"],
                quality_details=q,
                severity=sev_block["severity"],
                severity_status=sev_block["severity_status"],
                affected_area_pct=sev_block["affected_area_pct"],
                localization_status=loc_info["localization_status"],
                expert_review_required=out["expert_review_required"],
                supported_class_status="unsupported" if out.get("ood_rejected") or out["prediction_status"] == "Unsupported crop" else "supported",
                model_version="hierarchical-router-v1",
                dataset_version=dataset_version,
                latency_ms=out["latency_ms"],
                limitations=[
                    "Image-based prediction requires field/KVK confirmation before applying chemical treatment.",
                    sev_block["message"],
                ],
            ),
            req_id,
        )

    @app.post("/predict/crop", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_crop(request: Request, image: UploadFile = File(...)) -> JSONResponse:
        return await _execute_diagnosis(request, image, crop_hint=None, allow_quality_bypass=False, stage_mode="crop")

    @app.post("/predict/disease", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_disease(
        request: Request,
        image: UploadFile = File(...),
        crop: Optional[str] = Form(default=None),
    ) -> JSONResponse:
        return await _execute_diagnosis(request, image, crop_hint=crop, allow_quality_bypass=False, stage_mode="complete")

    @app.post("/predict/complete", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_complete(
        request: Request,
        image: UploadFile = File(...),
        crop: Optional[str] = Form(default=None),
    ) -> JSONResponse:
        return await _execute_diagnosis(request, image, crop_hint=crop, allow_quality_bypass=False, stage_mode="complete")

    @app.post("/predict", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_compat(
        request: Request,
        image: UploadFile = File(...),
        crop: Optional[str] = Form(default=None),
    ) -> JSONResponse:
        return await _execute_diagnosis(request, image, crop_hint=crop, allow_quality_bypass=False, stage_mode="complete")

    @app.post("/internal/predict/complete", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key), Depends(verify_internal_test_key)])
    async def internal_predict_bypass(
        request: Request,
        image: UploadFile = File(...),
        crop: Optional[str] = Form(default=None),
        skip_quality: bool = False,
    ) -> JSONResponse:
        """Protected internal test route only; public routes cannot bypass quality validation."""
        return await _execute_diagnosis(request, image, crop_hint=crop, allow_quality_bypass=skip_quality, stage_mode="complete")

    @app.post("/predict/severity", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_severity(request: Request, image: UploadFile = File(...)) -> JSONResponse:
        return await _execute_diagnosis(request, image, crop_hint=None, allow_quality_bypass=False, stage_mode="severity")

    @app.post("/predict/risk", dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_risk(request: Request, body: SeasonalRiskRequest) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        out = predict_seasonal_environmental_risk(
            crop=body.crop,
            state=body.state,
            district=body.district,
            month=body.month,
            season=body.season,
            growth_stage=body.growth_stage,
            temperature=body.temperature,
            humidity=body.humidity,
            rainfall=body.rainfall,
            disease=body.disease,
            weather_source=body.weather_source,
            weather_observed_at=body.weather_observed_at,
        )
        payload = {"request_id": req_id, "status": "completed", **out}
        monitor.record_prediction({"request_id": req_id, "prediction_status": out["risk_category"], "crop": body.crop, "status": "completed"})
        return JSONResponse(status_code=200, content=payload, headers={"X-Request-Id": req_id})

    @app.get("/predictions/{request_id}", dependencies=[Depends(verify_api_key)])
    def get_prediction(request_id: str) -> Dict[str, Any]:
        rec = monitor.get_prediction_by_id(request_id)
        if rec is None:
            raise HTTPException(status_code=404, detail=f"Prediction request '{request_id}' not found.")
        return rec

    return app


app = create_app()
