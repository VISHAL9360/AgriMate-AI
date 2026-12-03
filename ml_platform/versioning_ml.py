"""Production model artifact validation, checksum verification, multi-metric promotion & safe rollback."""
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import torch

try:
    from .backbones import build_backbone_classifier
except ImportError:  # pragma: no cover
    from backbones import build_backbone_classifier


MLFLOW_AVAILABLE = importlib.util.find_spec("mlflow") is not None


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_candidate_bundle(candidate_summary: Dict[str, Any]) -> Dict[str, Any]:
    """Validate artifact load, metadata, class mapping, checksum & evaluation report existence."""
    issues: List[str] = []
    weights_raw = candidate_summary.get("weights_path")
    art_dir_raw = candidate_summary.get("artifact_dir")
    weights_path = Path(weights_raw) if weights_raw else (Path(art_dir_raw) / "model.pt" if art_dir_raw else None)
    art_dir = Path(art_dir_raw) if art_dir_raw else (weights_path.parent if weights_path else None)

    for req_field in ("model_version", "backbone_name"):
        if not candidate_summary.get(req_field):
            issues.append(f"Missing required metadata field '{req_field}'.")

    if not weights_path or not weights_path.exists():
        return {"valid": False, "issues": issues + [f"Weights file missing: {weights_path}"], "weights_sha256": None}

    class_names_file = (art_dir / "class_names.json") if art_dir else None
    if not class_names_file or not class_names_file.exists():
        issues.append(f"Missing class_names.json in {art_dir}")
        class_map: Dict[str, str] = {}
    else:
        try:
            class_map = json.loads(class_names_file.read_text(encoding="utf-8"))
            if not isinstance(class_map, dict) or len(class_map) < 2:
                issues.append("class_names.json must map >= 2 classes cleanly.")
        except Exception as exc:
            issues.append(f"Corrupt class_names.json: {exc}")
            class_map = {}

    eval_report = candidate_summary.get("evaluation_report_path")
    if eval_report and not Path(eval_report).exists():
        issues.append(f"Referenced evaluation report does not exist: {eval_report}")
    elif not eval_report and art_dir:
        has_any_eval = any((art_dir / "evaluation" / f).exists() for f in ("test_evaluation.json", "validation_evaluation.json"))
        if not has_any_eval and not (candidate_summary.get("test_metrics") or candidate_summary.get("validation_metrics")):
            issues.append("Missing evaluation metrics and evaluation report file.")

    # Attempt real artifact load & forward shape smoke check
    weights_sha = None
    try:
        weights_sha = _sha256_file(weights_path)
        ckpt = torch.load(weights_path, map_location="cpu", weights_only=True)
        cnames = ckpt.get("class_names", [])
        bname = ckpt.get("backbone_name") or candidate_summary.get("backbone_name")
        img_sz = int(ckpt.get("image_size", 224))
        if class_map and len(cnames) != len(class_map):
            issues.append(f"Class count mismatch: checkpoint={len(cnames)} vs class_names.json={len(class_map)}")
        model = build_backbone_classifier(bname, num_classes=len(cnames), pretrained=False, offline_mode=True)
        model.load_state_dict(ckpt["state_dict"])
        model.eval()
        with torch.no_grad():
            out = model(torch.zeros(1, 3, img_sz, img_sz))
        if out.shape != (1, len(cnames)):
            issues.append(f"Unexpected model output shape {tuple(out.shape)}")
    except Exception as exc:
        issues.append(f"Artifact failed load/forward sanity check: {type(exc).__name__}: {exc}")

    return {"valid": len(issues) == 0, "issues": issues, "weights_sha256": weights_sha}


def log_experiment_run(experiments_dir: Path, run_summary: Dict[str, Any]) -> Dict[str, Any]:
    """Record training experiment metadata locally and optionally sync to MLflow if installed."""
    experiments_dir.mkdir(parents=True, exist_ok=True)
    log_file = experiments_dir / "experiments_log.jsonl"
    record = {
        "logged_at_utc": datetime.now(timezone.utc).isoformat(),
        "mlflow_synced": False,
        **run_summary,
    }

    if MLFLOW_AVAILABLE:
        try:
            import mlflow  # type: ignore

            mlflow.set_tracking_uri(f"file://{(experiments_dir / 'mlruns').resolve().as_posix()}")
            mlflow.set_experiment(str(run_summary.get("experiment_name", "agrimate")))
            with mlflow.start_run(run_name=str(run_summary.get("model_version", "run"))):
                mlflow.log_params(
                    {
                        "backbone": run_summary.get("backbone_name"),
                        "initialization_mode": run_summary.get("initialization_mode"),
                        "dataset_version": run_summary.get("dataset_version"),
                        "device": run_summary.get("device_used"),
                    }
                )
                metrics_src = run_summary.get("test_metrics") or run_summary.get("validation_metrics") or {}
                for k, v in metrics_src.items():
                    if isinstance(v, (int, float)):
                        mlflow.log_metric(k, float(v))
            record["mlflow_synced"] = True
        except Exception:
            record["mlflow_synced"] = False

    with open(log_file, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record


def _load_registry(registry_path: Path) -> Dict[str, Any]:
    if not registry_path.exists():
        return {"active": {}, "history": {}}
    with open(registry_path, encoding="utf-8") as f:
        return json.load(f)


def _save_registry_atomic(registry_path: Path, data: Dict[str, Any]) -> None:
    registry_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = registry_path.with_suffix(".json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    tmp.replace(registry_path)


def _extract_metrics(summary: Optional[Dict[str, Any]]) -> Dict[str, float]:
    if not summary:
        return {}
    m = summary.get("external_field_metrics") or summary.get("test_metrics") or summary.get("validation_metrics") or {}
    return {
        "macro_f1": float(m.get("macro_f1", 0.0)),
        "macro_recall": float(m.get("macro_recall", 0.0)),
        "ece": float(m.get("ece", 1.0)),
    }


def promote_model_candidate(
    models_root: Path,
    slot_key: str,
    candidate_summary: Dict[str, Any],
    min_macro_f1: float = 0.0,
    min_macro_recall: float = 0.0,
    max_ece: float = 1.0,
    validate_artifact: bool = True,
    force: bool = False,
) -> Dict[str, Any]:
    """Promote candidate ONLY after bundle verification, multi-metric gates, & non-regression check."""
    reg_path = models_root / "registry.json"
    reg = _load_registry(reg_path)
    current = reg["active"].get(slot_key)

    weights_sha = candidate_summary.get("weights_sha256")
    if validate_artifact:
        check = validate_candidate_bundle(candidate_summary)
        if not check["valid"]:
            reg["history"].setdefault(slot_key, []).append({**candidate_summary, "promotion_status": "rejected_invalid_artifact", "validation_issues": check["issues"]})
            _save_registry_atomic(reg_path, reg)
            return {
                "promoted": False,
                "reason": f"Artifact validation failed: {'; '.join(check['issues'])}",
                "active_version": current.get("model_version") if current else None,
            }
        weights_sha = check["weights_sha256"]

    cand_m = _extract_metrics(candidate_summary)
    curr_m = _extract_metrics(current)

    gate_failures: List[str] = []
    if cand_m.get("macro_f1", 0.0) < min_macro_f1:
        gate_failures.append(f"macro_f1 {cand_m.get('macro_f1')} < {min_macro_f1}")
    if cand_m.get("macro_recall", 0.0) < min_macro_recall:
        gate_failures.append(f"macro_recall {cand_m.get('macro_recall')} < {min_macro_recall}")
    if cand_m.get("ece", 1.0) > max_ece:
        gate_failures.append(f"ece {cand_m.get('ece')} > {max_ece}")
    if current is not None and not force:
        if cand_m.get("macro_f1", 0.0) < curr_m.get("macro_f1", 0.0):
            gate_failures.append(f"F1 regression: candidate {cand_m.get('macro_f1'):.4f} < active {curr_m.get('macro_f1'):.4f}")
        if cand_m.get("macro_recall", 0.0) < curr_m.get("macro_recall", 0.0) - 0.01:
            gate_failures.append(f"Recall regression: candidate {cand_m.get('macro_recall'):.4f} < active {curr_m.get('macro_recall'):.4f}")

    if gate_failures and not force:
        reg["history"].setdefault(slot_key, []).append({**candidate_summary, "promotion_status": "rejected_gate", "gate_failures": gate_failures})
        _save_registry_atomic(reg_path, reg)
        return {
            "promoted": False,
            "reason": "; ".join(gate_failures),
            "active_version": current.get("model_version") if current else None,
        }

    if current is not None:
        reg["history"].setdefault(slot_key, []).append({**current, "promotion_status": "archived"})
    reg["active"][slot_key] = {
        **candidate_summary,
        "weights_sha256": weights_sha,
        "promotion_status": "active",
        "promoted_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    _save_registry_atomic(reg_path, reg)
    return {
        "promoted": True,
        "slot": slot_key,
        "active_version": candidate_summary.get("model_version"),
        "macro_f1": cand_m.get("macro_f1"),
        "macro_recall": cand_m.get("macro_recall"),
        "weights_sha256": weights_sha,
    }


def rollback_model_version(models_root: Path, slot_key: str, validate_artifact: bool = True) -> Dict[str, Any]:
    """Restore previous archived model artifact cleanly after verifying it still loads safely."""
    reg_path = models_root / "registry.json"
    reg = _load_registry(reg_path)
    hist = reg.get("history", {}).get(slot_key, [])
    archived = [h for h in hist if h.get("promotion_status") == "archived"]
    if not archived:
        return {"rolled_back": False, "reason": f"No prior archived version available for '{slot_key}'."}

    restored = archived[-1]
    if validate_artifact and (restored.get("weights_path") or restored.get("artifact_dir")):
        chk = validate_candidate_bundle(restored)
        if not chk["valid"]:
            return {"rolled_back": False, "reason": f"Archived model failed integrity check: {chk['issues']}"}

    hist.remove(restored)
    curr = reg.get("active", {}).get(slot_key)
    if curr:
        hist.append({**curr, "promotion_status": "rolled_back_from"})
    restored["promotion_status"] = "active"
    restored["rolled_back_at_utc"] = datetime.now(timezone.utc).isoformat()
    reg["active"][slot_key] = restored
    _save_registry_atomic(reg_path, reg)
    return {"rolled_back": True, "slot": slot_key, "active_version": restored.get("model_version")}
