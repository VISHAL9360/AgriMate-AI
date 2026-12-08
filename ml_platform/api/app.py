"""Production-hardened FastAPI ML inference service (fail-closed auth, bounded reads, non-blocking pool)."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import hmac
import json
import logging
import os
from pathlib import Path
import threading
import time
import uuid
from typing import Any, Dict, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import joblib
import numpy as np
import pandas as pd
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
    from ..keras_adapter import ExistingKerasDiseaseModel
    from ..localization_severity import (
        compute_severity_from_segmentation_mask,
        predict_localization,
    )
    from ..monitoring import ProductionMonitor
    from ..quality_gate import validate_upload_bytes
    from ..seasonal_risk import predict_seasonal_environmental_risk
    from .schemas import (
        CropRecommendRequest,
        FertilizerRecommendRequest,
        HealthResponse,
        SeasonalRiskRequest,
        StandardPredictionResponse,
        YieldPredictRequest,
    )
except ImportError:  # pragma: no cover
    from ml_platform.architectures import HierarchicalModelRouter
    from ml_platform.env_inspector import (
        canonical_crop_slug,
        detect_hardware_resources,
        load_ml_config,
        resolve_ml_paths,
    )
    from ml_platform.keras_adapter import ExistingKerasDiseaseModel
    from ml_platform.localization_severity import (
        compute_severity_from_segmentation_mask,
        predict_localization,
    )
    from ml_platform.monitoring import ProductionMonitor
    from ml_platform.quality_gate import validate_upload_bytes
    from ml_platform.seasonal_risk import predict_seasonal_environmental_risk
    from ml_platform.api.schemas import (
        CropRecommendRequest,
        FertilizerRecommendRequest,
        HealthResponse,
        SeasonalRiskRequest,
        StandardPredictionResponse,
        YieldPredictRequest,
    )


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
    enable_existing_keras: Optional[bool] = None,
) -> FastAPI:
    eff_cfg_path = config_path
    if eff_cfg_path is None:
        env_cfg = os.environ.get("AGRIMATE_ML_CONFIG", "").strip()
        if env_cfg:
            eff_cfg_path = Path(env_cfg)
        elif (Path(__file__).resolve().parents[1] / "config.d_drive.yaml").exists() and Path("D:/AGRIMATE_MODELS/registry.json").exists():
            eff_cfg_path = Path(__file__).resolve().parents[1] / "config.d_drive.yaml"
    cfg = load_ml_config(eff_cfg_path)
    paths = resolve_ml_paths(cfg, eff_cfg_path)
    env_models_dir = os.environ.get("AGRIMATE_MODELS_DIR", "").strip()
    models_root = models_root_override or (Path(env_models_dir) if env_models_dir else paths["models_root"])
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
    tabular_cache: Dict[str, Dict[str, Any]] = {}
    tabular_lock = threading.Lock()

    keras_flag_env = os.environ.get("AGRIMATE_ENABLE_EXISTING_KERAS", "true").strip().lower() != "false"
    use_existing_keras = (
        enable_existing_keras
        if enable_existing_keras is not None
        else (models_root_override is None and keras_flag_env)
    )
    keras_adapter = ExistingKerasDiseaseModel() if use_existing_keras else None
    startup_errors: list[str] = []

    def _has_hierarchical_weights() -> bool:
        return (models_root / "crop_classifier" / "model.pt").exists()

    def _initialize_models_once() -> None:
        startup_errors.clear()
        if _has_hierarchical_weights():
            _, err = router._get_bundle("crop_classifier", models_root / "crop_classifier")
            if err:
                startup_errors.append(err)
            disease_root = models_root / "disease_classifiers"
            if disease_root.exists():
                for d in sorted(disease_root.iterdir()):
                    if d.is_dir() and (d / "model.pt").exists():
                        _, derr = router._get_bundle(f"disease:{d.name}", d)
                        if derr:
                            startup_errors.append(derr)
            soil_dir = models_root / "soil_classifier"
            if (soil_dir / "model.pt").exists():
                _, serr = router._get_bundle("soil_classifier", soil_dir)
                if serr:
                    startup_errors.append(serr)
        elif keras_adapter is not None and keras_adapter.artifacts_present():
            if not keras_adapter.load() and keras_adapter.load_error:
                startup_errors.append(keras_adapter.load_error)

    # Eagerly initialize models once when creating app (supports both TestClient & uvicorn startup)
    _initialize_models_once()

    def _load_tabular_bundle(bundle_name: str) -> Optional[Dict[str, Any]]:
        with tabular_lock:
            if bundle_name in tabular_cache:
                return tabular_cache[bundle_name]
            bundle_path = models_root / "tabular" / f"{bundle_name}.joblib"
            if not bundle_path.exists():
                return None
            loaded = joblib.load(bundle_path)
            tabular_cache[bundle_name] = loaded
            return loaded

    def _build_tabular_row(
        feature_cols: list[str],
        values_by_alias: Dict[str, Any],
        numeric_cols: Optional[list[str]] = None,
        numeric_medians: Optional[Dict[str, float]] = None,
    ) -> pd.DataFrame:
        alias_norm = {k.strip().lower().replace("_", "").replace(" ", ""): v for k, v in values_by_alias.items()}
        num_set = set(numeric_cols or [])
        medians = numeric_medians or {}
        row_data: Dict[str, Any] = {}
        for col in feature_cols:
            norm = col.strip().lower().replace("_", "").replace(" ", "")
            val = alias_norm.get(norm)
            if val is None and norm in {"n"}:
                val = alias_norm.get("nitrogen")
            elif val is None and norm in {"p", "phosphorous"}:
                val = alias_norm.get("phosphorus")
            elif val is None and norm in {"k"}:
                val = alias_norm.get("potassium")
            elif val is None and norm in {"temparature"}:
                val = alias_norm.get("temperature")
            elif val is None and norm in {"soilcolor"}:
                val = alias_norm.get("soiltype")
            if val is None:
                row_data[col] = float(medians.get(col, 0.0)) if col in num_set else ""
            else:
                row_data[col] = val
        return pd.DataFrame([row_data], columns=feature_cols)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        _initialize_models_once()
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
    cors_raw = os.environ.get(
        "ML_CORS_ORIGINS",
        "http://localhost:5001,http://127.0.0.1:5001,http://localhost:5174,http://127.0.0.1:5174",
    )
    cors_origins = [o.strip() for o in cors_raw.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-API-Key", "X-Internal-Test-Key", "X-Request-Id"],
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

    def _vision_status_snapshot() -> Dict[str, Any]:
        avail = router.list_available_crop_models()
        keras_active = bool(keras_adapter is not None and keras_adapter.loaded and not avail["crop_classifier_loaded"])
        avail["existing_keras_loaded"] = keras_active
        if keras_adapter is not None:
            avail["existing_keras_device"] = str(keras_adapter.device)
            avail["existing_keras_classes"] = len(keras_adapter.class_names)
            avail["existing_keras_supported_crops"] = keras_adapter.supported_crops
        models_ready = bool(avail["crop_classifier_loaded"] or keras_active) and not startup_errors
        backend_name = (
            "hierarchical_pytorch"
            if avail["crop_classifier_loaded"]
            else ("existing_keras_torch" if keras_active else "none")
        )
        return {
            "available": avail,
            "models_ready": models_ready,
            "backend_name": backend_name,
        }

    @app.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        snap = _vision_status_snapshot()
        missing_prod_key = env_mode == "production" and not _current_api_key()
        if missing_prod_key:
            status_val = "misconfigured_missing_api_key"
        elif startup_errors or not snap["models_ready"]:
            status_val = "degraded"
        else:
            status_val = "ok"
        gpu_name = hw["gpus"][0]["name"] if hw.get("gpus") else None
        return HealthResponse(
            status=status_val,
            environment=env_mode,
            api_key_configured=bool(_current_api_key()),
            device=hw["recommended_device"],
            gpu_name=gpu_name,
            models_ready=snap["models_ready"] and not missing_prod_key,
            active_backend=snap["backend_name"],
            models_loaded=snap["available"],
            telemetry_summary=monitor.summarize_telemetry(),
            error=startup_errors[0] if startup_errors else None,
        )

    @app.get("/ready")
    def ready() -> JSONResponse:
        snap = _vision_status_snapshot()
        missing_prod_key = env_mode == "production" and not _current_api_key()
        is_ready = bool(snap["models_ready"] and not missing_prod_key and not startup_errors)
        body = {
            "ready": is_ready,
            "active_backend": snap["backend_name"],
            "device": hw["recommended_device"],
            "gpu_name": hw["gpus"][0]["name"] if hw.get("gpus") else None,
            "models_loaded": snap["available"],
            "errors": startup_errors,
        }
        return JSONResponse(status_code=200 if is_ready else 503, content=body)

    @app.get("/model-info", dependencies=[Depends(verify_api_key)])
    def model_info() -> Dict[str, Any]:
        snap = _vision_status_snapshot()
        return {
            "active_backend": snap["backend_name"],
            "models_ready": snap["models_ready"],
            "hardware": hw,
            "hierarchical_models": router.list_available_crop_models(),
            "existing_keras_model": keras_adapter.info() if keras_adapter is not None else None,
            "registry": _read_registry().get("active", {}),
            "dataset_version": dataset_version,
        }

    @app.get("/models", dependencies=[Depends(verify_api_key)])
    def list_models() -> Dict[str, Any]:
        snap = _vision_status_snapshot()
        return {
            "available_weights": snap["available"],
            "active_backend": snap["backend_name"],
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
                if _has_hierarchical_weights():
                    return {
                        "stage": "complete",
                        "backend": "hierarchical_pytorch",
                        "data": router.predict(img, crop_hint=crop_hint, skip_quality=True),
                    }
                if keras_adapter is not None and keras_adapter.artifacts_present():
                    return {
                        "stage": "complete",
                        "backend": "existing_keras_torch",
                        "data": keras_adapter.predict(img, crop_hint=crop_hint, include_gradcam=True),
                    }
                return {
                    "stage": "complete",
                    "backend": "hierarchical_pytorch",
                    "data": router.predict(img, crop_hint=crop_hint, skip_quality=True),
                }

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
        except Exception as exc:
            logger.exception("req=%s unexpected inference error: %s", req_id, exc)
            return _reply(
                500,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="error",
                    prediction_status="Inference error",
                    image_quality=q["quality_status"],
                    quality_details=q,
                    supported_class_status="error",
                    model_version="error",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error="Internal inference error occurred; see service logs.",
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

        is_keras_backend = out_wrap.get("backend") == "existing_keras_torch"
        model_ver = "legacy-keras-mobilenetv2-18c" if is_keras_backend else "hierarchical-router-v1"
        limitations = [
            "Image-based prediction requires field/KVK confirmation before applying chemical treatment.",
            sev_block["message"],
        ]
        if is_keras_backend:
            limitations.insert(
                0,
                "Served by existing trained 18-class MobileNetV2 Keras model (Apple, Banana, Bellpepper, Carrot, Cassava, Cherry) on PyTorch "
                f"{out.get('device', hw['recommended_device'])}; crops outside these 6 produce types cannot be diagnosed by this model.",
            )
            if not out.get("calibrated"):
                limitations.insert(
                    1,
                    f"Provisional uncalibrated softmax softening (T={out.get('temperature', 1.5)}) is active because temperature.json is absent; treat confidence as uncalibrated triage.",
                )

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
                calibrated=bool(out.get("calibrated", not is_keras_backend)),
                gradcam_overlay=out.get("gradcam_overlay"),
                gradcam_available=bool(out.get("gradcam_available")),
                model_version=model_ver,
                dataset_version=dataset_version,
                latency_ms=out["latency_ms"],
                limitations=limitations,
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

    @app.post("/predict/soil", response_model=StandardPredictionResponse, dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_soil(request: Request, image: UploadFile = File(...)) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        t0 = time.perf_counter()
        raw_bytes = await _read_bounded_upload(image, max_bytes=max_upload_bytes)
        soil_q_cfg = {**q_cfg, "min_plant_tissue_ratio": 0.0}

        try:
            img, q = await _run_off_loop(lambda: validate_upload_bytes(raw_bytes, cfg=soil_q_cfg))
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
                    error="Soil image validation timed out cleanly.",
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

        if not q["suitable"]:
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
                    error=q["issues"][0] if q["issues"] else "Soil image failed quality checks.",
                ),
                req_id,
            )

        # Detect clear green foliage accidentally uploaded to Soil endpoint
        probe_arr = np.asarray(img.resize((224, 224)), dtype=np.float32)
        green_mask = (probe_arr[:, :, 1] > probe_arr[:, :, 2] + 10.0) & (probe_arr[:, :, 1] > probe_arr[:, :, 0] * 1.05) & (probe_arr[:, :, 1] > 45.0)
        green_ratio = round(float(np.mean(green_mask)), 3)

        try:
            st = await _run_off_loop(
                lambda: router._predict_bundle("soil_classifier", models_root / "soil_classifier", img, is_crop_stage=False)
            )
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
                    error=f"Soil inference exceeded {req_timeout}s concurrency timeout.",
                ),
                req_id,
            )

        if not st["available"]:
            return _reply(
                503,
                StandardPredictionResponse(
                    request_id=req_id,
                    status="model_unavailable",
                    prediction_status="Model unavailable",
                    image_quality=q["quality_status"],
                    quality_details=q,
                    supported_class_status="untrained",
                    model_version="unavailable",
                    dataset_version=dataset_version,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                    error=st.get("load_error") or "Soil classifier weights are unavailable locally.",
                ),
                req_id,
            )

        foliage_ood = green_ratio > 0.30
        ood_flag = bool(st["ood_rejected"] or foliage_ood)
        soil_label = "unknown_or_non_soil" if ood_flag else st["label"]
        pred_status = "Unknown condition" if ood_flag else st["status_label"]
        return _reply(
            200,
            StandardPredictionResponse(
                request_id=req_id,
                status="completed",
                prediction_status=pred_status,
                crop="Soil",
                condition_type="soil_texture",
                predicted_condition=soil_label,
                confidence=st["confidence"],
                top3=st.get("top3", []),
                evidence_tier="Insufficient or out-of-distribution evidence" if ood_flag else st.get("evidence_tier"),
                image_quality=q["quality_status"],
                quality_details={**q, "green_foliage_ratio": green_ratio},
                expert_review_required=bool(st["expert_verification_required"] or ood_flag),
                supported_class_status="unsupported" if ood_flag else "supported",
                model_version="soil-classifier-v1",
                dataset_version=dataset_version,
                latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                limitations=[
                    "Camera soil texture classification provides visual soil grouping only; send lab soil samples for exact NPK ppm and pH.",
                    *(["Green foliage dominated the image; upload bare soil surface without leaves."] if foliage_ood else []),
                ],
            ),
            req_id,
        )

    @app.post("/predict/crop-recommend", dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_crop_recommend(request: Request, body: CropRecommendRequest) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        bundle = _load_tabular_bundle("crop_recommender")
        if bundle is None:
            return JSONResponse(
                status_code=503,
                content={"request_id": req_id, "status": "model_unavailable", "error": "crop_recommender.joblib is not trained locally."},
                headers={"X-Request-Id": req_id},
            )
        pipe = bundle["pipeline"]
        cols = bundle["feature_columns"]
        df = _build_tabular_row(
            cols,
            {
                "nitrogen": body.nitrogen,
                "phosphorus": body.phosphorus,
                "potassium": body.potassium,
                "temperature": body.temperature,
                "humidity": body.humidity,
                "ph": body.ph,
                "rainfall": body.rainfall,
                "soil_type": body.soil_type or "",
                "season": body.season or "",
            },
            numeric_cols=bundle.get("numeric_columns"),
            numeric_medians=bundle.get("numeric_medians"),
        )
        pred_crop = str(pipe.predict(df)[0])
        top_crops = []
        if hasattr(pipe, "predict_proba"):
            probs = pipe.predict_proba(df)[0]
            classes = list(getattr(pipe, "classes_", bundle.get("classes", [])))
            order = np.argsort(probs)[::-1][: body.top_k]
            top_crops = [{"crop": str(classes[int(i)]), "confidence": round(float(probs[int(i)]), 4)} for i in order]
        return JSONResponse(
            status_code=200,
            content={
                "request_id": req_id,
                "status": "completed",
                "recommended_crop": pred_crop,
                "top_recommendations": top_crops,
                "model_version": f"crop-recommender-{bundle.get('best_model', 'sklearn')}-v1",
                "dataset_version": dataset_version,
                "is_real_ai": True,
            },
            headers={"X-Request-Id": req_id},
        )

    @app.post("/predict/fertilizer", dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_fertilizer(request: Request, body: FertilizerRecommendRequest) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        bundle = _load_tabular_bundle("fertilizer_recommender")
        if bundle is None:
            return JSONResponse(
                status_code=503,
                content={"request_id": req_id, "status": "model_unavailable", "error": "fertilizer_recommender.joblib is not trained locally."},
                headers={"X-Request-Id": req_id},
            )
        pipe = bundle["pipeline"]
        cols = bundle["feature_columns"]
        df = _build_tabular_row(
            cols,
            {
                "temperature": body.temperature,
                "humidity": body.humidity,
                "moisture": body.moisture,
                "soil_type": body.soil_type,
                "crop_type": body.crop_type,
                "nitrogen": body.nitrogen,
                "potassium": body.potassium,
                "phosphorus": body.phosphorus,
            },
            numeric_cols=bundle.get("numeric_columns"),
            numeric_medians=bundle.get("numeric_medians"),
        )
        pred_fert = str(pipe.predict(df)[0])
        top_ferts = []
        if hasattr(pipe, "predict_proba"):
            probs = pipe.predict_proba(df)[0]
            classes = list(getattr(pipe, "classes_", bundle.get("classes", [])))
            order = np.argsort(probs)[::-1][: body.top_k]
            top_ferts = [{"fertilizer": str(classes[int(i)]), "confidence": round(float(probs[int(i)]), 4)} for i in order]
        return JSONResponse(
            status_code=200,
            content={
                "request_id": req_id,
                "status": "completed",
                "recommended_fertilizer": pred_fert,
                "top_recommendations": top_ferts,
                "model_version": f"fertilizer-recommender-{bundle.get('best_model', 'sklearn')}-v1",
                "dataset_version": dataset_version,
                "is_real_ai": True,
            },
            headers={"X-Request-Id": req_id},
        )

    @app.post("/predict/yield", dependencies=[Depends(verify_api_key)])
    @limiter.limit(rate_limit_rule)
    async def predict_yield(request: Request, body: YieldPredictRequest) -> JSONResponse:
        req_id = _resolve_req_id(request.headers.get("X-Request-Id"))
        bundle = _load_tabular_bundle("seasonal_yield_risk")
        if bundle is None:
            return JSONResponse(
                status_code=503,
                content={"request_id": req_id, "status": "model_unavailable", "error": "seasonal_yield_risk.joblib is not trained locally."},
                headers={"X-Request-Id": req_id},
            )
        optional_inputs = {
            "production": body.production,
            "annual_rainfall": body.annual_rainfall,
            "fertilizer": body.fertilizer,
            "pesticide": body.pesticide,
        }
        imputed_fields = [k for k, v in optional_inputs.items() if v is None]
        df = _build_tabular_row(
            bundle["feature_columns"],
            {
                "crop": body.crop,
                "season": body.season,
                "state": body.state,
                "crop_year": body.crop_year,
                "area": body.area,
                **{k: v for k, v in optional_inputs.items() if v is not None},
            },
            numeric_cols=bundle.get("numeric_columns"),
            numeric_medians=bundle.get("numeric_medians"),
        )
        pred_yield = max(0.0, float(bundle["pipeline"].predict(df)[0]))
        quantiles = bundle.get("yield_quantiles") or {}
        q25 = float(quantiles.get("0.25", 0.6))
        q50 = float(quantiles.get("0.5", 1.03))
        yield_risk_band = "High Risk (Low Yield)" if pred_yield < q25 else "Moderate Risk" if pred_yield < q50 else "Low Risk"
        limitations = [
            "State/season yield regression captures historical macro-averages and does not model extreme localized pest/hail shocks."
        ]
        if imputed_fields:
            limitations.append(
                f"Optional numeric inputs not supplied ({', '.join(imputed_fields)}) were filled with dataset medians."
            )
        return JSONResponse(
            status_code=200,
            content={
                "request_id": req_id,
                "status": "completed",
                "crop": body.crop,
                "season": body.season,
                "state": body.state,
                "predicted_yield": round(pred_yield, 4),
                "yield_unit": "tonnes_per_hectare",
                "yield_risk_band": yield_risk_band,
                "imputed_fields": imputed_fields,
                "model_version": "seasonal-yield-risk-rf-v1",
                "dataset_version": dataset_version,
                "is_real_ai": True,
                "limitations": limitations,
            },
            headers={"X-Request-Id": req_id},
        )

    @app.get("/predictions/{request_id}", dependencies=[Depends(verify_api_key)])
    def get_prediction(request_id: str) -> Dict[str, Any]:
        rec = monitor.get_prediction_by_id(request_id)
        if rec is None:
            raise HTTPException(status_code=404, detail=f"Prediction request '{request_id}' not found.")
        return rec

    return app


app = create_app()
