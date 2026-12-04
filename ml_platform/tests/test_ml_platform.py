"""Comprehensive ML platform test suite covering Section 28 quality, OOD, training, API & safety scenarios."""
from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFilter
import pytest
import torch
import yaml

from ml_platform.api.app import create_app
from ml_platform.architectures import HierarchicalModelRouter, benchmark_three_architectures
from ml_platform.backbones import PretrainedWeightsUnavailableError, build_backbone_classifier
from ml_platform.calibration_ood import OODCalibrator, evaluate_ood_rejection
from ml_platform.env_inspector import (
    inspect_priority_crop_readiness,
    load_ml_config,
    resolve_ml_paths,
)
from ml_platform.localization_severity import (
    check_localization_training_readiness,
    compute_mask_iou_and_dice,
    compute_severity_from_segmentation_mask,
    convert_cvat_boxes_to_yolo,
    predict_localization,
)
from ml_platform.monitoring import ProductionMonitor
from ml_platform.optimizer import export_and_benchmark_optimizations
from ml_platform.quality_gate import validate_upload_bytes
from ml_platform.seasonal_risk import (
    benchmark_tabular_risk_models,
    predict_seasonal_environmental_risk,
)
from ml_platform.trainer import (
    TrainingInputError,
    train_and_evaluate_classifier,
    train_multilabel_classifier,
    validate_training_inputs,
)
from ml_platform.versioning_ml import (
    log_experiment_run,
    promote_model_candidate,
    rollback_model_version,
    validate_candidate_bundle,
)


def _img_bytes(pil_img: Image.Image, fmt: str = "JPEG") -> bytes:
    buf = io.BytesIO()
    pil_img.save(buf, format=fmt, quality=92)
    return buf.getvalue()


def _make_leaf_image(
    seed: int = 1,
    size: int = 192,
    healthy: bool = True,
    multi_leaf: bool = False,
    dark: bool = False,
    bright: bool = False,
    blur: bool = False,
    non_plant_sky: bool = False,
) -> Image.Image:
    rng = np.random.default_rng(seed)
    if non_plant_sky:
        # Blue textured pattern with zero foliage pigment
        arr = rng.integers(0, 35, size=(size, size, 3), dtype=np.uint8)
        arr[..., 0] = np.clip(arr[..., 0] + 20, 0, 255)
        arr[..., 1] = np.clip(arr[..., 1] + 90, 0, 255)
        arr[..., 2] = np.clip(arr[..., 2] + 210, 0, 255)
        img = Image.fromarray(arr, mode="RGB")
        draw = ImageDraw.Draw(img)
        draw.line([(0, 20), (size, size - 20)], fill=(120, 180, 255), width=3)
        return img

    arr = rng.integers(0, 50, size=(size, size, 3), dtype=np.uint8)
    if dark:
        arr = rng.integers(2, 18, size=(size, size, 3), dtype=np.uint8)
        return Image.fromarray(arr, mode="RGB")
    if bright:
        arr = rng.integers(242, 255, size=(size, size, 3), dtype=np.uint8)
        return Image.fromarray(arr, mode="RGB")

    # Soil / natural field background + bright green foreground leaf silhouette for realistic contrast
    arr[..., 0] += 70
    arr[..., 1] += 55
    arr[..., 2] += 35
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    if multi_leaf:
        draw.ellipse([10, 12, size // 2 + 10, size - 14], fill=(45, 165, 45), outline=(25, 95, 25), width=2)
        draw.ellipse([size // 2 - 12, 20, size - 10, size - 10], fill=(70, 180, 55), outline=(35, 110, 30), width=2)
    else:
        draw.ellipse([size // 6, size // 6, (5 * size) // 6, (5 * size) // 6], fill=(55, 175, 50), outline=(25, 105, 25), width=3)
    if not healthy:
        # Distinct necrotic/fungal spots & high-frequency concentric lesions
        for k in range(size // 4, (3 * size) // 4, 24):
            draw.ellipse([k, k, k + 18, k + 18], fill=(165, 80, 30), outline=(85, 35, 10), width=2)
    else:
        for k in range(size // 4, (3 * size) // 4, 20):
            draw.line([(size // 4, k), ((3 * size) // 4, k + 8)], fill=(120, 225, 110), width=2)
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(radius=9.0))
    return img


def test_backbone_factory_instantiates_all_candidates_and_blocks_silent_random_fallback():
    x = torch.randn(2, 3, 224, 224)
    for b in ("tiny_cnn", "mobilenet_v3_small", "efficientnet_b0", "convnext_tiny", "resnet50"):
        model = build_backbone_classifier(b, num_classes=4, pretrained=False, offline_mode=True)
        logits, feats = model.forward_with_features(x)
        assert logits.shape == (2, 4)
        assert feats.shape[0] == 2
        assert model.initialization_mode in {"tiny_cnn_scratch", "explicit_offline_random_init"}

    # Requesting pretrained=True while offline without cache MUST fail explicitly (never silent random fallback)
    with pytest.raises(PretrainedWeightsUnavailableError):
        build_backbone_classifier("efficientnet_b2", num_classes=3, pretrained=True, offline_mode=True)


def test_pretraining_validation_and_checkpoint_resume(tmp_path: Path):
    splits = _create_synthetic_splits(tmp_path)
    # 1. Empty split rejected
    with pytest.raises(TrainingInputError, match="Empty or insufficient"):
        validate_training_inputs({"train": [], "validation": []}, ["Rice / Paddy", "Tomato"], lambda r, m: m[r["crop"]])

    # 2. Corrupt image rejected before training starts
    corrupt_splits = {"train": list(splits["train"]), "validation": list(splits["validation"])}
    bad_p = tmp_path / "corrupt_train.jpg"
    bad_p.write_bytes(b"not-valid-jpeg")
    corrupt_splits["train"] = [*corrupt_splits["train"], {**corrupt_splits["train"][0], "resolved_path": str(bad_p)}]
    with pytest.raises(TrainingInputError, match="Corrupt image"):
        validate_training_inputs(corrupt_splits, ["Rice / Paddy", "Tomato"], lambda r, m: m[r["crop"]])

    # 3. Missing/unknown class mapping rejected
    with pytest.raises(TrainingInputError, match="Label mapping failure"):
        validate_training_inputs(splits, ["OnlyOne", "MissingCrop"], lambda r, m: m[r["crop"]])

    # 4. Checkpoint save & resume-after-interruption recovers smoothly
    cfg_step1 = {
        "project": {"seed": 42},
        "preprocessing": {"image_size": 96},
        "training": {"device": "cpu", "head_epochs": 1, "finetune_epochs": 1, "batch_size": 8, "pretrained_default": False, "checkpoint_every_epoch": True},
    }
    res1 = train_and_evaluate_classifier(
        experiment_name="resume_test",
        model_version="resume-v1",
        split_records=splits,
        class_names=["Rice / Paddy", "Tomato"],
        label_fn=lambda r, m: m[r["crop"]],
        output_dir=tmp_path / "resume_out",
        backbone_name="tiny_cnn",
        config=cfg_step1,
    )
    ckpt_file = Path(res1["latest_checkpoint_path"])
    assert ckpt_file.exists()

    cfg_step2 = {
        "project": {"seed": 42},
        "preprocessing": {"image_size": 96},
        "training": {"device": "cpu", "head_epochs": 1, "finetune_epochs": 2, "batch_size": 8, "pretrained_default": False, "checkpoint_every_epoch": True},
    }
    res2 = train_and_evaluate_classifier(
        experiment_name="resume_test",
        model_version="resume-v2",
        split_records=splits,
        class_names=["Rice / Paddy", "Tomato"],
        label_fn=lambda r, m: m[r["crop"]],
        output_dir=tmp_path / "resume_out",
        backbone_name="tiny_cnn",
        config=cfg_step2,
        resume_from=ckpt_file,
    )
    assert res2["resumed_from_checkpoint"] is True
    assert "macro_precision" in res2["test_metrics"]
    assert "per_class_calibration" in res2["calibration_metrics"]
    assert res2["calibration_metrics"]["ood_validated"] is False


def test_quality_gate_handles_all_field_and_failure_inputs():
    # 1. Valid healthy / diseased / multi-leaf photos -> Acceptable
    for im in (
        _make_leaf_image(seed=1, healthy=True),
        _make_leaf_image(seed=2, healthy=False),
        _make_leaf_image(seed=3, healthy=False, multi_leaf=True),
    ):
        decoded, q = validate_upload_bytes(_img_bytes(im))
        assert decoded is not None
        assert q["suitable"] is True
        assert q["quality_status"] == "Acceptable"

    # 2. Blurry -> Needs better photograph
    _, q_blur = validate_upload_bytes(_img_bytes(_make_leaf_image(seed=4, blur=True)))
    assert q_blur["suitable"] is False
    assert q_blur["quality_status"] == "Needs better photograph"

    # 3. Extreme darkness -> Needs better photograph
    _, q_dark = validate_upload_bytes(_img_bytes(_make_leaf_image(seed=5, dark=True)))
    assert q_dark["suitable"] is False
    assert q_dark["quality_status"] == "Needs better photograph"

    # 4. Overexposure -> Needs better photograph
    _, q_bright = validate_upload_bytes(_img_bytes(_make_leaf_image(seed=6, bright=True)))
    assert q_bright["suitable"] is False
    assert q_bright["quality_status"] == "Needs better photograph"

    # 5. Non-plant photograph (sky/water) -> Insufficient visual evidence
    _, q_sky = validate_upload_bytes(_img_bytes(_make_leaf_image(seed=7, non_plant_sky=True)))
    assert q_sky["suitable"] is False
    assert q_sky["quality_status"] == "Insufficient visual evidence"

    # 6. Corrupt / Invalid bytes / Oversized -> Unsupported image
    _, q_corrupt = validate_upload_bytes(b"bad-jpeg-data")
    assert q_corrupt["quality_status"] == "Unsupported image"

    _, q_big = validate_upload_bytes(b"0" * (11 * 1024 * 1024), cfg={"max_upload_mb": 10.0})
    assert q_big["quality_status"] == "Unsupported image"


def _create_synthetic_splits(tmp_path: Path) -> dict:
    """Create grouped synthetic train/validation/test/external_test splits strictly in tmp_path."""
    splits = {"train": [], "validation": [], "test": [], "external_test": []}
    specs = [
        ("train", 16),
        ("validation", 8),
        ("test", 8),
        ("external_test", 4),
    ]
    img_counter = 0
    for sp_name, per_class_total in specs:
        for crop in ("Rice / Paddy", "Tomato"):
            for cond, is_healthy in (("Healthy", True), ("Blight", False)):
                count = max(2, per_class_total // 4)
                for _ in range(count):
                    img_counter += 1
                    crop_dir = crop.replace(" / ", "_")
                    fp = tmp_path / "imgs" / sp_name / crop_dir / cond / f"img_{img_counter}.jpg"
                    fp.parent.mkdir(parents=True, exist_ok=True)
                    tint_seed = img_counter + (1000 if crop == "Tomato" else 0)
                    _make_leaf_image(seed=tint_seed, size=128, healthy=is_healthy).save(fp, format="JPEG")
                    splits[sp_name].append(
                        {
                            "image_id": f"id_{img_counter}",
                            "file_path": str(fp),
                            "resolved_path": str(fp),
                            "crop": crop,
                            "condition": cond,
                            "condition_type": "healthy" if is_healthy else "fungal_disease",
                            "source_type": "field_collection" if sp_name == "external_test" else "public_dataset",
                            "geographic_origin": "India" if sp_name == "external_test" else "public",
                            "state": "Tamil Nadu" if sp_name == "external_test" else "",
                            "plant_id": f"plant_{img_counter}",
                            "farm_id": f"farm_{img_counter}",
                            "session_id": f"sess_{img_counter}",
                            "sha256": f"sha_{img_counter}",
                            "duplicate_cluster_id": "",
                        }
                    )
    return splits


def test_architecture_comparison_calibration_ood_optimization_and_api(tmp_path: Path):
    splits = _create_synthetic_splits(tmp_path)
    cfg = {
        "project": {"seed": 42, "version": "1.0.0"},
        "preprocessing": {"image_size": 96},
        "training": {"device": "cpu", "head_epochs": 1, "finetune_epochs": 1, "batch_size": 8, "pretrained_default": False},
        "calibration_ood": {"strong_confidence_threshold": 0.75, "low_confidence_threshold": 0.45, "min_top2_margin": 0.05},
    }

    work_dir = tmp_path / "models"
    comp = benchmark_three_architectures(splits, work_dir=work_dir, backbone_name="tiny_cnn", config=cfg)
    assert "architecture_a_global" in comp
    assert "architecture_c_hierarchical" in comp
    assert comp["architecture_b_independent"]["crop_models_count"] == 2

    # Check evaluation artifacts exist
    hier_crop = work_dir / "hierarchical" / "crop_classifier"
    assert (hier_crop / "evaluation" / "test_confusion_matrix.png").exists()
    assert (hier_crop / "evaluation" / "test_reliability.png").exists()
    assert (hier_crop / "evaluation" / "test_per_class_metrics.csv").exists()

    # Check OOD calibrator rejects extreme unknown embeddings / logits
    cal = OODCalibrator.load(hier_crop / "calibrator_ood.json")
    ood_assess = cal.assess_prediction(
        logits=np.array([-8.0, -8.5]),
        embedding=np.full((128,), -1.0),
        is_crop_stage=True,
    )
    assert ood_assess["ood_rejected"] is True
    assert ood_assess["status_label"] == "Unsupported crop"

    # Check optimization export & parity benchmark (TorchScript + INT8 dynamic quantization)
    opt_res = export_and_benchmark_optimizations(hier_crop)
    assert Path(opt_res["torchscript"]["path"]).exists()
    assert Path(opt_res["int8_dynamic"]["path"]).exists()

    # Check FastAPI service over Hierarchical Router + missing metadata + bad inputs + risk + prediction trace
    app = create_app(models_root_override=work_dir / "hierarchical")
    client = TestClient(app)

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["models_loaded"]["crop_classifier_loaded"] is True

    # Valid leaf request (missing crop metadata triggers Stage 1 Crop ID -> Stage 2 Disease Router)
    valid_bytes = _img_bytes(_make_leaf_image(seed=99, size=192, healthy=False))
    resp = client.post("/predict/complete", files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "completed"
    # Severity must NEVER be inferred from classifier confidence
    assert body["severity"] in {"Healthy", None}
    if body["severity"] is None:
        assert body["severity_status"] == "Severity unavailable"

    # Lookup recorded prediction trace by request_id
    req_id = body["request_id"]
    tr = client.get(f"/predictions/{req_id}")
    assert tr.status_code == 200
    assert tr.json()["request_id"] == req_id

    # Valid leaf request using regional crop alias "Paddy" -> routes to trained "rice_paddy" model cleanly
    resp_paddy = client.post(
        "/predict/disease",
        files={"image": ("paddy_leaf.jpg", valid_bytes, "image/jpeg")},
        data={"crop": "Paddy"},
    )
    assert resp_paddy.status_code == 200
    assert resp_paddy.json()["crop"] == "Rice / Paddy"
    assert client.get("/models/Paddy").status_code == 200

    # Unsupported crop hint -> 503 Model unavailable (never fabricates diagnosis)
    resp_unsub = client.post(
        "/predict/complete",
        files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")},
        data={"crop": "Pineapple"},
    )
    assert resp_unsub.status_code == 503
    assert resp_unsub.json()["prediction_status"] == "Unsupported crop"

    # Corrupt upload -> 400 Unsupported image
    resp_bad = client.post("/predict/complete", files={"image": ("bad.jpg", b"broken", "image/jpeg")})
    assert resp_bad.status_code == 400
    assert resp_bad.json()["prediction_status"] == "Unsupported image"

    # Non-plant photo -> 422 Insufficient visual evidence
    sky_bytes = _img_bytes(_make_leaf_image(seed=15, non_plant_sky=True))
    resp_sky = client.post("/predict/complete", files={"image": ("sky.jpg", sky_bytes, "image/jpeg")})
    assert resp_sky.status_code == 422
    assert resp_sky.json()["prediction_status"] == "Insufficient visual evidence"

    # Severity endpoint refuses fabricated severity when no segmentation mask is available
    resp_sev = client.post("/predict/severity", files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")})
    assert resp_sev.status_code == 200
    assert resp_sev.json()["severity_status"] == "Severity unavailable"

    # Seasonal risk endpoint
    resp_risk = client.post(
        "/predict/risk",
        json={"crop": "Rice", "state": "Tamil Nadu", "month": 10, "temperature": 26.0, "humidity": 86.0, "rainfall": 12.0},
    )
    assert resp_risk.status_code == 200
    assert resp_risk.json()["risk_category"] == "High"


def test_api_key_protection_and_untrained_model_503(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ML_API_KEY", "secret-agri-key")
    empty_app = create_app(models_root_override=tmp_path / "empty_models")
    client = TestClient(empty_app)

    assert client.get("/models").status_code == 401
    assert client.get("/models", headers={"X-API-Key": "secret-agri-key"}).status_code == 200

    valid_bytes = _img_bytes(_make_leaf_image(seed=12, size=192))
    res = client.post(
        "/predict/complete",
        headers={"X-API-Key": "secret-agri-key"},
        files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")},
    )
    assert res.status_code == 503
    assert res.json()["prediction_status"] == "Model unavailable"


def test_multilabel_localization_severity_seasonal_ml_versioning_and_monitoring(tmp_path: Path):
    splits = _create_synthetic_splits(tmp_path)
    ml_res = train_multilabel_classifier(
        experiment_name="ml_multi_test",
        train_records=splits["train"],
        val_records=splits["validation"],
        class_names=["Rice", "Blight"],
        label_fn=lambda r, m: [1.0 if r["crop"] == "Rice" else 0.0, 1.0 if r["condition"] == "Blight" else 0.0],
        output_dir=tmp_path / "multi",
        epochs=1,
        img_size=96,
    )
    assert ml_res["multilabel_evaluation"]["multilabel_mode"] is True

    # Localization CVAT XML -> YOLO & Mask Severity
    cvat_xml = tmp_path / "boxes.xml"
    cvat_xml.write_text(
        '<annotations><image name="img1.jpg" width="100" height="100">'
        '<box label="Blight" xtl="10" ytl="10" xbr="50" ybr="50"/></image></annotations>',
        encoding="utf-8",
    )
    yolo_info = convert_cvat_boxes_to_yolo(cvat_xml, {"Blight": 0}, tmp_path / "yolo_labels")
    assert yolo_info["boxes_exported"] == 1
    assert check_localization_training_readiness(None, tmp_path / "yolo_labels")["ready_for_training"] is False

    leaf_m = np.ones((100, 100), dtype=np.uint8)
    lesion_m = np.zeros((100, 100), dtype=np.uint8)
    lesion_m[:20, :100] = 1  # 20% of leaf area
    sev = compute_severity_from_segmentation_mask(lesion_m, leaf_m, lesion_count=2)
    assert sev["severity"] == "Moderate"
    assert sev["affected_area_pct"] == 20.0
    assert compute_mask_iou_and_dice(lesion_m, lesion_m)["iou"] == 1.0

    # Seasonal tabular model comparison across LogReg / RF / XGBoost / LightGBM
    rng = np.random.default_rng(7)
    n = 36
    df = pd.DataFrame(
        {
            "temp": rng.uniform(18, 34, size=n),
            "humidity": rng.uniform(55, 95, size=n),
            "rainfall": rng.uniform(0, 25, size=n),
            "region_season_id": [f"rs_{i // 4}" for i in range(n)],
        }
    )
    df["outbreak"] = ((df["humidity"] > 74) & (df["temp"] < 30)).astype(int)
    tab = benchmark_tabular_risk_models(df, ["temp", "humidity", "rainfall"])
    assert tab["status"] == "evaluated"
    assert "logistic_regression" in tab["models"]
    assert "random_forest" in tab["models"]
    assert predict_seasonal_environmental_risk("Rice", "Tamil Nadu")["risk_category"] == "Insufficient data"

    # Model promotion gate validates real artifacts, blocks corrupt/regressions & allows rollback
    models_root = tmp_path / "reg"

    def _make_valid_bundle(ver: str, f1: float, rec: float) -> dict:
        bdir = tmp_path / f"bundle_{ver}"
        bdir.mkdir(parents=True, exist_ok=True)
        m = build_backbone_classifier("tiny_cnn", num_classes=2, pretrained=False)
        torch.save({"state_dict": m.state_dict(), "backbone_name": "tiny_cnn", "class_names": ["Healthy", "Blast"], "image_size": 96}, bdir / "model.pt")
        (bdir / "class_names.json").write_text(json.dumps({"0": "Healthy", "1": "Blast"}), encoding="utf-8")
        (bdir / "evaluation").mkdir(exist_ok=True)
        rep_p = bdir / "evaluation" / "test_evaluation.json"
        rep_p.write_text(json.dumps({"macro_f1": f1, "macro_recall": rec}), encoding="utf-8")
        return {
            "model_version": ver,
            "backbone_name": "tiny_cnn",
            "artifact_dir": str(bdir),
            "weights_path": str(bdir / "model.pt"),
            "evaluation_report_path": str(rep_p),
            "test_metrics": {"macro_f1": f1, "macro_recall": rec, "ece": 0.05},
        }

    good_v1 = _make_valid_bundle("v1", 0.85, 0.85)
    worse_v2 = _make_valid_bundle("v2", 0.62, 0.60)
    better_v3 = _make_valid_bundle("v3", 0.91, 0.90)

    # Corrupt artifact candidate must be rejected safely
    bad_bundle = {**good_v1, "model_version": "v_corrupt", "weights_path": str(tmp_path / "does_not_exist.pt")}
    assert validate_candidate_bundle(bad_bundle)["valid"] is False
    assert promote_model_candidate(models_root, "rice", bad_bundle)["promoted"] is False

    assert promote_model_candidate(models_root, "rice", good_v1)["promoted"] is True
    assert promote_model_candidate(models_root, "rice", worse_v2)["promoted"] is False
    assert promote_model_candidate(models_root, "rice", better_v3)["promoted"] is True
    assert rollback_model_version(models_root, "rice")["active_version"] == "v1"
    log_experiment_run(models_root / "experiments", good_v1)

    # Bounded telemetry rotation & monitoring counters
    mon = ProductionMonitor(models_root / "monitoring", max_log_bytes=4096)
    for i in range(60):
        mon.record_prediction({"request_id": f"R-{i}", "status": "completed", "prediction_status": "Supported prediction", "crop": "Tomato", "model_version": "v1", "confidence": 0.9})
    assert (models_root / "monitoring" / "predictions_log.jsonl.1").exists()
    telem = mon.summarize_telemetry()
    assert "error_rate" in telem and "model_unavailable_rate" in telem

    farmer_fb = mon.submit_correction_feedback("AGR-REQ-1", "Rice", "Blast", "farmer_1", reviewer_role="farmer")
    expert_fb = mon.submit_correction_feedback("AGR-REQ-1", "Rice", "Rice Blast", "kvk_dr", reviewer_role="expert_verified")
    assert farmer_fb["eligible_for_retraining"] is False
    assert expert_fb["eligible_for_retraining"] is True


def test_fastapi_security_hardening_limits_timeout_and_stale_risk(tmp_path: Path, monkeypatch):
    # 1. Production mode fails closed when ML_API_KEY is unset
    monkeypatch.delenv("ML_API_KEY", raising=False)
    prod_app = create_app(models_root_override=tmp_path / "empty_m", environment_override="production")
    p_client = TestClient(prod_app)
    assert p_client.get("/health").json()["status"] == "misconfigured_missing_api_key"
    assert p_client.get("/models").status_code == 503

    # 2. Public route ignores quality bypass; protected internal route enforces X-Internal-Test-Key
    monkeypatch.setenv("AGRIMATE_ENV", "development")
    monkeypatch.setenv("ML_INTERNAL_TEST_KEY", "internal-only-secret")
    dev_app = create_app(models_root_override=tmp_path / "empty_m2", environment_override="development")
    d_client = TestClient(dev_app)

    blur_bytes = _img_bytes(_make_leaf_image(seed=4, blur=True))
    res_pub = d_client.post("/predict/complete?skip_quality=true", files={"image": ("blur.jpg", blur_bytes, "image/jpeg")}, headers={"X-Request-Id": "TRACE-TEST-01"})
    assert res_pub.status_code == 422
    assert res_pub.headers.get("X-Request-Id") == "TRACE-TEST-01"

    res_int_forbidden = d_client.post("/internal/predict/complete?skip_quality=true", files={"image": ("blur.jpg", blur_bytes, "image/jpeg")})
    assert res_int_forbidden.status_code == 403

    res_int_ok = d_client.post(
        "/internal/predict/complete?skip_quality=true",
        headers={"X-Internal-Test-Key": "internal-only-secret"},
        files={"image": ("blur.jpg", blur_bytes, "image/jpeg")},
    )
    assert res_int_ok.status_code == 503  # bypassed quality cleanly and reported missing model

    # 3. Bounded upload rejects >max_upload_mb without buffering giant payload (HTTP 413)
    cfg = load_ml_config()
    cfg["quality_gate"]["max_upload_mb"] = 0.01  # 10 KB limit for fast test
    cfg["serving"]["rate_limit"] = "2/minute"
    tiny_cfg_p = tmp_path / "tiny_cfg.yaml"
    tiny_cfg_p.write_text(yaml.safe_dump(cfg), encoding="utf-8")
    lim_app = create_app(config_path=tiny_cfg_p, models_root_override=tmp_path / "empty_m3")
    l_client = TestClient(lim_app)
    big_bytes = _img_bytes(_make_leaf_image(seed=3, size=320))
    assert len(big_bytes) > 10240
    res_413 = l_client.post("/predict/complete", files={"image": ("big.jpg", big_bytes, "image/jpeg")})
    assert res_413.status_code == 413

    # 4. Localization unavailable & Stale/Invalid Seasonal Risk validation
    assert predict_localization()["localization_status"] == "Localization unavailable"
    old_ts = (datetime.now(timezone.utc) - timedelta(hours=36)).isoformat()
    res_stale = d_client.post(
        "/predict/risk",
        json={"crop": "Rice", "state": "Tamil Nadu", "month": 10, "temperature": 27.0, "humidity": 84.0, "weather_observed_at": old_ts},
    )
    assert res_stale.status_code == 200
    assert res_stale.json()["weather_stale"] is True
    assert res_stale.json()["prediction_mode"] == "rule_based_environmental_suitability"
    res_bad_temp = predict_seasonal_environmental_risk("Rice", "Tamil Nadu", temperature=120.0, humidity=50.0)
    assert res_bad_temp["risk_category"] == "Insufficient data"

    # 5. Corrupt model file triggers graceful 503 Model unavailable instead of unhandled crash
    corrupt_dir = tmp_path / "corrupt_models" / "crop_classifier"
    corrupt_dir.mkdir(parents=True, exist_ok=True)
    (corrupt_dir / "model.pt").write_bytes(b"corrupt-torch-ckpt")
    (corrupt_dir / "calibrator_ood.json").write_text("{}", encoding="utf-8")
    c_app = create_app(models_root_override=tmp_path / "corrupt_models", environment_override="development")
    c_client = TestClient(c_app)
    valid_bytes = _img_bytes(_make_leaf_image(seed=1, size=192))
    res_corrupt = c_client.post("/predict/complete", files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")})
    assert res_corrupt.status_code == 503
    assert "Corrupt or unloadable model artifact" in res_corrupt.json()["error"]

    # 6. Rate limiting (HTTP 429) enforcement on third rapid request
    assert l_client.post("/predict/risk", json={"crop": "Rice", "state": "Tamil Nadu", "temperature": 27.0, "humidity": 85.0}).status_code == 200
    assert l_client.post("/predict/risk", json={"crop": "Rice", "state": "Tamil Nadu", "temperature": 27.0, "humidity": 85.0}).status_code == 200
    assert l_client.post("/predict/risk", json={"crop": "Rice", "state": "Tamil Nadu", "temperature": 27.0, "humidity": 85.0}).status_code == 429

    # 7. Request timeout enforcement -> HTTP 504
    t_app = create_app(models_root_override=tmp_path / "empty_m4", environment_override="development", request_timeout_override=1e-9)
    t_client = TestClient(t_app)
    res_504 = t_client.post("/predict/complete", files={"image": ("leaf.jpg", valid_bytes, "image/jpeg")})
    assert res_504.status_code == 504

    # 8. OOD challenge report explicitly flags unvalidated when missing vs validated when scored
    assert evaluate_ood_rejection([{"ood_rejected": False}], None)["ood_validated"] is False
    assert evaluate_ood_rejection([{"ood_rejected": False}], [{"ood_rejected": True}] * 5)["ood_validated"] is True


def test_real_doc1_priority_crops_audit_is_strictly_honest():
    cfg = load_ml_config()
    paths = resolve_ml_paths(cfg)
    prio = inspect_priority_crop_readiness(paths, cfg)
    assert prio["extensible_registry_crops"] == 89
    assert set(prio["stage_1_priority"].keys()) == {"Rice / Paddy", "Tomato", "Chilli"}
    for crop_info in prio["stage_1_priority"].values():
        assert crop_info["images_in_splits"] == 0
        assert crop_info["trainable_now"] is False


def test_soil_tabular_endpoints_and_targeted_hierarchical_cli(tmp_path: Path):
    import csv
    from ml_platform.run_training import run_targeted_hierarchical_training
    from ml_platform.train_tabular_models import run_all_tabular_trainers

    # 1. Empty models root -> soil & tabular endpoints fail closed with 503
    empty_app = create_app(models_root_override=tmp_path / "empty_m", environment_override="development")
    e_client = TestClient(empty_app)
    rng = np.random.default_rng(11)
    soil_arr = np.clip(rng.integers(0, 95, size=(160, 160, 3)) + np.array([110, 70, 40]), 0, 255).astype(np.uint8)
    soil_bytes = _img_bytes(Image.fromarray(soil_arr, mode="RGB"))
    assert e_client.post("/predict/soil", files={"image": ("soil.jpg", soil_bytes, "image/jpeg")}).status_code == 503
    assert e_client.post(
        "/predict/crop-recommend",
        json={"nitrogen": 80, "phosphorus": 40, "potassium": 40, "temperature": 25, "humidity": 80, "ph": 6.5, "rainfall": 200},
    ).status_code == 503
    assert e_client.post(
        "/predict/fertilizer",
        json={"temperature": 28, "humidity": 65, "moisture": 40, "soil_type": "Loamy", "crop_type": "Paddy", "nitrogen": 30, "potassium": 20, "phosphorus": 15},
    ).status_code == 503
    assert e_client.post(
        "/predict/yield",
        json={"crop": "Rice", "season": "Kharif", "state": "Tamil Nadu", "area": 100.0},
    ).status_code == 503

    # 2. Targeted hierarchical training + atomic promotion
    splits = _create_synthetic_splits(tmp_path)
    models_root = tmp_path / "models_targeted"
    cfg = {
        "project": {"seed": 42, "version": "1.0.0"},
        "preprocessing": {"image_size": 96},
        "training": {"device": "cpu", "head_epochs": 1, "finetune_epochs": 1, "batch_size": 8, "pretrained_default": False},
        "models": {"min_samples_per_class_to_train": 2, "min_total_samples_per_crop_to_train": 4},
        "calibration_ood": {"strong_confidence_threshold": 0.70, "low_confidence_threshold": 0.40, "min_top2_margin": 0.05},
    }
    hier = run_targeted_hierarchical_training(
        split_records=splits,
        models_root=models_root,
        experiments_dir=models_root / "experiments",
        cfg=cfg,
        crop_backbone="tiny_cnn",
        disease_backbone="tiny_cnn",
        target_crops=["Rice / Paddy"],
        promote=True,
    )
    assert hier["promotions"]["crop_classifier"]["promoted"] is True
    assert hier["promotions"]["disease_rice_paddy"]["promoted"] is True
    assert "Tomato" not in hier["disease_classifiers"]

    # 3. Synthetic Soil CNN bundle -> 200 on bare soil, OOD fallback on bright green foliage, 422 on blur
    soil_dir = models_root / "soil_classifier"
    soil_splits = {"train": [], "validation": [], "test": [], "external_test": []}
    for sp_name, n_per in (("train", 6), ("validation", 3), ("test", 3)):
        for cond, tint in (("Alluvial soil", [120, 95, 70]), ("Black Soil", [45, 40, 38])):
            for i in range(n_per):
                fp = tmp_path / "soil_imgs" / sp_name / cond.replace(" ", "_") / f"s_{i}.jpg"
                fp.parent.mkdir(parents=True, exist_ok=True)
                arr = np.clip(rng.integers(0, 90, size=(128, 128, 3)) + np.array(tint), 0, 255).astype(np.uint8)
                Image.fromarray(arr, mode="RGB").save(fp, format="JPEG")
                soil_splits[sp_name].append({"image_id": f"{sp_name}_{cond}_{i}", "file_path": str(fp), "resolved_path": str(fp), "crop": "Soil", "condition": cond})
    train_and_evaluate_classifier(
        experiment_name="soil_test",
        model_version="soil-v1",
        split_records=soil_splits,
        class_names=["Alluvial soil", "Black Soil"],
        label_fn=lambda r, m: m[r["condition"]],
        output_dir=soil_dir,
        backbone_name="tiny_cnn",
        config=cfg,
        supported_crops=["Soil"],
    )

    # 4. Synthetic Tabular models -> 200 on /predict/crop-recommend & /predict/fertilizer
    tab_root = tmp_path / "tab"
    (tab_root / "crop_soil_npk").mkdir(parents=True, exist_ok=True)
    (tab_root / "fertilizer").mkdir(parents=True, exist_ok=True)
    (tab_root / "weather_yield_risk").mkdir(parents=True, exist_ok=True)
    with open(tab_root / "crop_soil_npk" / "Crop_recommendation.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["N", "P", "K", "temperature", "humidity", "ph", "rainfall", "label"])
        for i in range(30):
            lbl = "rice" if i % 2 == 0 else "maize"
            w.writerow([90 if lbl == "rice" else 60, 42, 43, 25.0, 82.0 if lbl == "rice" else 60.0, 6.5, 220.0 if lbl == "rice" else 80.0, lbl])
    with open(tab_root / "fertilizer" / "fert.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Temparature", "Humidity", "Moisture", "Soil Type", "Crop Type", "Nitrogen", "Potassium", "Phosphorous", "Fertilizer Name"])
        for i in range(30):
            fert = "Urea" if i % 2 == 0 else "DAP"
            w.writerow([28, 70, 45, "Loamy", "Paddy", 40 if fert == "Urea" else 15, 20, 35 if fert == "DAP" else 10, fert])
    with open(tab_root / "weather_yield_risk" / "crop_yield.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Crop", "Crop_Year", "Season", "State", "Area", "Production", "Annual_Rainfall", "Fertilizer", "Pesticide", "Yield"])
        for i in range(40):
            area = 100.0 + i * 10.0
            prod = area * (2.5 if i % 2 == 0 else 0.9)
            w.writerow(["Rice", 2020 + (i % 4), "Kharif", "Tamil Nadu", area, prod, 1100.0 + i, 5000.0, 120.0, prod / area])
    run_all_tabular_trainers(tab_root, models_root)

    live_app = create_app(models_root_override=models_root, environment_override="development")
    l_client = TestClient(live_app)
    res_soil = l_client.post("/predict/soil", files={"image": ("soil.jpg", soil_bytes, "image/jpeg")})
    assert res_soil.status_code == 200
    assert res_soil.json()["crop"] == "Soil"

    leaf_bytes = _img_bytes(_make_leaf_image(seed=2, size=192, healthy=True))
    res_soil_leaf = l_client.post("/predict/soil", files={"image": ("leaf.jpg", leaf_bytes, "image/jpeg")})
    assert res_soil_leaf.status_code == 200
    assert res_soil_leaf.json()["predicted_condition"] == "unknown_or_non_soil"

    blur_bytes = _img_bytes(_make_leaf_image(seed=4, blur=True))
    assert l_client.post("/predict/soil", files={"image": ("blur.jpg", blur_bytes, "image/jpeg")}).status_code == 422

    res_cr = l_client.post(
        "/predict/crop-recommend",
        json={"nitrogen": 90, "phosphorus": 42, "potassium": 43, "temperature": 25, "humidity": 82, "ph": 6.5, "rainfall": 220},
    )
    assert res_cr.status_code == 200
    assert res_cr.json()["recommended_crop"] in {"rice", "maize"}

    res_ft = l_client.post(
        "/predict/fertilizer",
        json={"temperature": 28, "humidity": 70, "moisture": 45, "soil_type": "Loamy", "crop_type": "Paddy", "nitrogen": 40, "potassium": 20, "phosphorus": 10},
    )
    assert res_ft.status_code == 200
    assert res_ft.json()["recommended_fertilizer"] in {"Urea", "DAP"}

    res_yd = l_client.post(
        "/predict/yield",
        json={"crop": "Rice", "season": "Kharif", "state": "Tamil Nadu", "area": 100.0, "production": 250.0, "annual_rainfall": 1100.0},
    )
    assert res_yd.status_code == 200
    assert res_yd.json()["predicted_yield"] > 0.0
    assert "annual_rainfall" not in res_yd.json()["imputed_fields"]
    assert "fertilizer" in res_yd.json()["imputed_fields"]
