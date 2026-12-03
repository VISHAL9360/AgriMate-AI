"""Bounded-log production prediction telemetry, drift monitoring, and expert-gated feedback queue."""
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Optional


class ProductionMonitor:
    """Tracks prediction telemetry, errors, unavailability, OOD rates, and expert-only retraining labels."""

    def __init__(self, monitoring_dir: Path, max_log_bytes: int = 5 * 1024 * 1024):
        self.monitoring_dir = monitoring_dir
        self.max_log_bytes = max(4096, int(max_log_bytes))
        self.predictions_log = monitoring_dir / "predictions_log.jsonl"
        self.feedback_log = monitoring_dir / "feedback_log.jsonl"
        self.monitoring_dir.mkdir(parents=True, exist_ok=True)

    def _append_bounded_jsonl(self, file_path: Path, entry: Dict[str, Any]) -> None:
        if file_path.exists() and file_path.stat().st_size >= self.max_log_bytes:
            backup = file_path.with_suffix(".jsonl.1")
            if backup.exists():
                backup.unlink()
            file_path.replace(backup)
        with open(file_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    def record_prediction(self, payload: Dict[str, Any]) -> None:
        # Never persist base64 raw images in telemetry logs
        sanitized = {k: v for k, v in payload.items() if k not in {"gradcam_overlay", "raw_image", "image_bytes"}}
        entry = {"recorded_at_utc": datetime.now(timezone.utc).isoformat(), **sanitized}
        self._append_bounded_jsonl(self.predictions_log, entry)

    def get_prediction_by_id(self, request_id: str) -> Optional[Dict[str, Any]]:
        for candidate in (self.predictions_log, self.predictions_log.with_suffix(".jsonl.1")):
            if not candidate.exists():
                continue
            with open(candidate, encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    rec = json.loads(line)
                    if rec.get("request_id") == request_id:
                        return rec
        return None

    def summarize_telemetry(self, recent_limit: int = 500) -> Dict[str, Any]:
        if not self.predictions_log.exists():
            return {"total_requests": 0, "error_rate": 0.0, "model_unavailable_rate": 0.0, "drift_alert": False}
        rows: List[Dict[str, Any]] = []
        with open(self.predictions_log, encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    rows.append(json.loads(line))
        recent = rows[-recent_limit:]
        if not recent:
            return {"total_requests": 0, "error_rate": 0.0, "model_unavailable_rate": 0.0, "drift_alert": False}

        n = len(recent)
        status_counts = Counter(r.get("prediction_status", "unknown") for r in recent)
        crop_counts = Counter(r.get("crop") or "unknown" for r in recent)
        model_version_counts = Counter(r.get("model_version") or "unknown" for r in recent)
        latencies = [float(r["latency_ms"]) for r in recent if r.get("latency_ms") is not None]
        confs = [float(r["confidence"]) for r in recent if r.get("confidence") is not None]

        errors = sum(1 for r in recent if r.get("status") in {"error", "timeout", "rejected"})
        unavailable = sum(1 for r in recent if r.get("status") == "model_unavailable" or r.get("prediction_status") == "Model unavailable")
        unknown_cnt = sum(1 for r in recent if r.get("prediction_status") in {"Unknown condition", "Unsupported crop"})
        low_conf_cnt = sum(1 for r in recent if r.get("prediction_status") == "Low-confidence prediction")
        ood_rate = round((unknown_cnt + low_conf_cnt) / n, 4)

        expert_fb_cnt = 0
        unverified_fb_cnt = 0
        if self.feedback_log.exists():
            with open(self.feedback_log, encoding="utf-8") as f:
                for line in f:
                    if not line.strip():
                        continue
                    fb = json.loads(line)
                    if fb.get("eligible_for_retraining"):
                        expert_fb_cnt += 1
                    else:
                        unverified_fb_cnt += 1

        drift_alert = n >= 10 and ood_rate > 0.35
        return {
            "total_requests": len(rows),
            "window_size": n,
            "error_count": errors,
            "error_rate": round(errors / n, 4),
            "model_unavailable_count": unavailable,
            "model_unavailable_rate": round(unavailable / n, 4),
            "unknown_condition_rate": round(unknown_cnt / n, 4),
            "low_confidence_rate": round(low_conf_cnt / n, 4),
            "ood_or_uncertain_rate": ood_rate,
            "status_distribution": dict(status_counts),
            "crop_distribution": dict(crop_counts),
            "model_version_distribution": dict(model_version_counts),
            "mean_confidence": round(sum(confs) / len(confs), 4) if confs else None,
            "mean_latency_ms": round(sum(latencies) / len(latencies), 2) if latencies else None,
            "expert_corrections_count": expert_fb_cnt,
            "unverified_farmer_feedback_count": unverified_fb_cnt,
            "drift_alert": drift_alert,
            "drift_note": (
                "High rate of OOD/low-confidence inputs detected; inspect regional drift or camera quality."
                if drift_alert
                else "Within normal OOD monitoring bounds."
            ),
        }

    def submit_correction_feedback(
        self,
        request_id: str,
        corrected_crop: Optional[str],
        corrected_condition: str,
        submitted_by: str,
        reviewer_role: str = "farmer",
    ) -> Dict[str, Any]:
        """Store field feedback; ONLY expert-verified labels may enter retraining queues."""
        is_expert = reviewer_role in {"expert_verified", "agronomist", "kvk_adjudicator"}
        entry = {
            "recorded_at_utc": datetime.now(timezone.utc).isoformat(),
            "request_id": request_id,
            "corrected_crop": corrected_crop,
            "corrected_condition": corrected_condition,
            "submitted_by": submitted_by,
            "reviewer_role": reviewer_role,
            "eligible_for_retraining": is_expert,
            "note": (
                "Queued for verified retraining set."
                if is_expert
                else "Logged as unverified field feedback; human agronomist verification required before retraining."
            ),
        }
        self._append_bounded_jsonl(self.feedback_log, entry)
        return entry
