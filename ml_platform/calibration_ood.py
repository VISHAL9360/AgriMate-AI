"""Confidence calibration (Temperature Scaling, ECE, Brier) & OOD / unknown-image rejection."""
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.optimize import minimize_scalar
import torch


def softmax_np(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(1e-3, float(temperature))
    scaled = logits / t
    scaled = scaled - np.max(scaled, axis=-1, keepdims=True)
    e = np.exp(scaled)
    return e / np.sum(e, axis=-1, keepdims=True)


def fit_temperature_scaling(val_logits: np.ndarray, val_labels: np.ndarray) -> Dict[str, float]:
    """Optimize scalar temperature T > 0 on held-out validation logits via Negative Log-Likelihood."""
    if len(val_logits) == 0 or len(np.unique(val_labels)) < 1:
        return {"temperature": 1.0, "val_nll_before": 0.0, "val_nll_after": 0.0, "calibrated": False}

    def nll(t: float) -> float:
        probs = softmax_np(val_logits, temperature=t)
        p_true = np.clip(probs[np.arange(len(val_labels)), val_labels], 1e-7, 1.0)
        return float(-np.mean(np.log(p_true)))

    before = nll(1.0)
    res = minimize_scalar(nll, bounds=(0.25, 5.0), method="bounded")
    best_t = float(round(res.x, 4))
    after = float(res.fun)
    return {
        "temperature": best_t,
        "val_nll_before": round(before, 5),
        "val_nll_after": round(after, 5),
        "calibrated": True,
    }


def compute_ece_and_brier(probs: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> Dict[str, Any]:
    """Compute Expected Calibration Error (ECE), multi-class Brier score, and reliability bin table."""
    if len(probs) == 0:
        return {"ece": 0.0, "brier_score": 0.0, "bins": []}

    confidences = np.max(probs, axis=1)
    preds = np.argmax(probs, axis=1)
    accuracies = (preds == labels).astype(np.float64)

    one_hot = np.zeros_like(probs, dtype=np.float64)
    one_hot[np.arange(len(labels)), labels] = 1.0
    brier = float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))

    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins: List[Dict[str, float | int]] = []
    for i in range(n_bins):
        lo, hi = float(edges[i]), float(edges[i + 1])
        if i == n_bins - 1:
            mask = (confidences >= lo) & (confidences <= hi)
        else:
            mask = (confidences >= lo) & (confidences < hi)
        cnt = int(np.sum(mask))
        if cnt > 0:
            avg_conf = float(np.mean(confidences[mask]))
            avg_acc = float(np.mean(accuracies[mask]))
            ece += (cnt / len(labels)) * abs(avg_acc - avg_conf)
            bins.append({"bin_low": round(lo, 2), "bin_high": round(hi, 2), "count": cnt, "avg_conf": round(avg_conf, 4), "avg_acc": round(avg_acc, 4)})
    return {"ece": round(float(ece), 5), "brier_score": round(brier, 5), "bins": bins}


def compute_per_class_calibration(
    probs: np.ndarray,
    labels: np.ndarray,
    idx_to_class: Dict[int, str],
) -> List[Dict[str, Any]]:
    """Compute per-class calibration diagnostics (support, mean prob vs empirical rate)."""
    if len(probs) == 0:
        return []
    diagnostics: List[Dict[str, Any]] = []
    for cid in sorted(idx_to_class.keys()):
        mask = labels == int(cid)
        support = int(np.sum(mask))
        mean_prob_true = float(np.mean(probs[mask, int(cid)])) if support > 0 else None
        top_acc = float(np.mean(np.argmax(probs[mask], axis=1) == int(cid))) if support > 0 else None
        gap = round(abs(mean_prob_true - top_acc), 4) if mean_prob_true is not None and top_acc is not None else None
        diagnostics.append(
            {
                "class_id": cid,
                "class_name": idx_to_class[cid],
                "support": support,
                "mean_assigned_prob": round(mean_prob_true, 4) if mean_prob_true is not None else None,
                "empirical_recall": round(top_acc, 4) if top_acc is not None else None,
                "calibration_gap": gap,
            }
        )
    return diagnostics


def evaluate_ood_rejection(
    id_assessments: List[Dict[str, Any]],
    ood_assessments: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Evaluate unknown rejection performance honestly without inventing thresholds when OOD data is missing."""
    if not id_assessments or not ood_assessments:
        return {
            "ood_validated": False,
            "reason": "Dedicated OOD / unseen-crop / non-plant challenge split missing; thresholds remain unverified.",
            "id_false_rejection_rate": (
                round(sum(1 for a in id_assessments if a.get("ood_rejected")) / len(id_assessments), 4)
                if id_assessments
                else None
            ),
            "ood_true_rejection_rate": None,
        }
    id_false_rej = sum(1 for a in id_assessments if a.get("ood_rejected")) / len(id_assessments)
    ood_true_rej = sum(1 for a in ood_assessments if a.get("ood_rejected")) / len(ood_assessments)
    return {
        "ood_validated": len(ood_assessments) >= 5,
        "id_count": len(id_assessments),
        "ood_count": len(ood_assessments),
        "id_false_rejection_rate": round(id_false_rej, 4),
        "ood_true_rejection_rate": round(ood_true_rej, 4),
    }


def compute_risk_coverage_curve(probs: np.ndarray, labels: np.ndarray) -> List[Dict[str, float]]:
    """Compute selective risk (error rate on accepted items) vs coverage across confidence thresholds."""
    if len(probs) == 0:
        return []
    confs = np.max(probs, axis=1)
    correct = (np.argmax(probs, axis=1) == labels).astype(np.float64)
    curve: List[Dict[str, float]] = []
    for thr in (0.4, 0.5, 0.6, 0.7, 0.8, 0.9):
        mask = confs >= thr
        cov = float(np.mean(mask))
        acc = float(np.mean(correct[mask])) if np.any(mask) else 1.0
        curve.append({"threshold": thr, "coverage": round(cov, 4), "selective_accuracy": round(acc, 4), "selective_risk": round(1.0 - acc, 4)})
    return curve


def plot_reliability_diagram(probs: np.ndarray, labels: np.ndarray, out_png: Path, title: str = "Calibration Reliability Diagram") -> Optional[str]:
    info = compute_ece_and_brier(probs, labels)
    out_png.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(5.5, 4.5))
    ax.plot([0, 1], [0, 1], "k--", label="Perfect calibration")
    if info["bins"]:
        xs = [b["avg_conf"] for b in info["bins"]]
        ys = [b["avg_acc"] for b in info["bins"]]
        ax.bar(xs, ys, width=0.08, alpha=0.65, edgecolor="#166534", color="#4ade80", label=f"Model (ECE={info['ece']:.3f})")
    ax.set_xlabel("Predicted Probability")
    ax.set_ylabel("Empirical Accuracy")
    ax.set_title(title)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.legend(loc="lower right")
    fig.tight_layout()
    fig.savefig(out_png, dpi=140)
    plt.close(fig)
    return str(out_png)


def compute_energy_score(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    """Liu et al. Free Energy E(x) = -T * log(sum(exp(logit / T))). Lower = more in-distribution."""
    t = max(1e-3, float(temperature))
    scaled = logits / t
    m = np.max(scaled, axis=-1, keepdims=True)
    lse = m.squeeze(-1) + np.log(np.sum(np.exp(scaled - m), axis=-1))
    return -t * lse


class OODCalibrator:
    """Combines Temperature Scaling + Energy Score + Penultimate Cosine Embedding Distance."""

    def __init__(
        self,
        temperature: float = 1.0,
        class_centroids: Optional[Dict[str, List[float]]] = None,
        energy_threshold: float = 0.0,
        strong_conf_threshold: float = 0.80,
        low_conf_threshold: float = 0.55,
        min_top2_margin: float = 0.12,
        min_cosine_similarity: float = 0.55,
        threshold_version: str = "ood-cal-v1.0",
        ood_validated: bool = False,
    ):
        self.temperature = float(temperature)
        self.class_centroids = class_centroids or {}
        self.energy_threshold = float(energy_threshold)
        self.strong_conf_threshold = float(strong_conf_threshold)
        self.low_conf_threshold = float(low_conf_threshold)
        self.min_top2_margin = float(min_top2_margin)
        self.min_cosine_similarity = float(min_cosine_similarity)
        self.threshold_version = threshold_version
        self.ood_validated = bool(ood_validated)

    @classmethod
    def fit(
        cls,
        val_logits: np.ndarray,
        val_embeddings: np.ndarray,
        val_labels: np.ndarray,
        idx_to_class: Dict[int, str],
        cfg: Optional[Dict[str, Any]] = None,
    ) -> Tuple["OODCalibrator", Dict[str, Any]]:
        c = cfg or {}
        temp_info = fit_temperature_scaling(val_logits, val_labels)
        t = temp_info["temperature"]

        # Fit normalized class centroids in penultimate embedding space
        centroids: Dict[str, List[float]] = {}
        cos_sims_correct: List[float] = []
        if len(val_embeddings) > 0:
            norms = np.linalg.norm(val_embeddings, axis=1, keepdims=True)
            normed = val_embeddings / np.clip(norms, 1e-8, None)
            for idx_val, name in idx_to_class.items():
                mask = val_labels == int(idx_val)
                if np.any(mask):
                    mean_vec = np.mean(normed[mask], axis=0)
                    mean_vec = mean_vec / max(1e-8, float(np.linalg.norm(mean_vec)))
                    centroids[name] = mean_vec.tolist()
                    sims = normed[mask] @ mean_vec
                    cos_sims_correct.extend(sims.tolist())

        energies = compute_energy_score(val_logits, temperature=t) if len(val_logits) else np.array([0.0])
        pct = float(c.get("max_energy_percentile", 95.0))
        # Add mild tolerance above validation percentile so normal field variations are not over-rejected
        energy_thresh = float(np.percentile(energies, pct) + 0.75)

        min_cos_default = float(c.get("min_embedding_cosine_sim", 0.55))
        adaptive_cos = (
            min(min_cos_default, float(np.percentile(cos_sims_correct, 5)) - 0.08)
            if cos_sims_correct
            else min_cos_default
        )

        calibrator = cls(
            temperature=t,
            class_centroids=centroids,
            energy_threshold=round(energy_thresh, 4),
            strong_conf_threshold=float(c.get("strong_confidence_threshold", 0.80)),
            low_conf_threshold=float(c.get("low_confidence_threshold", 0.55)),
            min_top2_margin=float(c.get("min_top2_margin", 0.12)),
            min_cosine_similarity=round(max(0.20, adaptive_cos), 4),
            threshold_version=str(c.get("threshold_version", "ood-cal-v1.0")),
            ood_validated=False,
        )
        cal_probs = softmax_np(val_logits, temperature=t) if len(val_logits) else np.empty((0, 0))
        metrics = {
            **temp_info,
            **compute_ece_and_brier(cal_probs, val_labels),
            "per_class_calibration": compute_per_class_calibration(cal_probs, val_labels, idx_to_class),
            "energy_threshold": calibrator.energy_threshold,
            "min_cosine_similarity": calibrator.min_cosine_similarity,
            "threshold_version": calibrator.threshold_version,
            "ood_validated": calibrator.ood_validated,
        }
        return calibrator, metrics

    def max_centroid_similarity(self, embedding: Optional[np.ndarray]) -> Optional[float]:
        if embedding is None or not self.class_centroids:
            return None
        vec = np.asarray(embedding, dtype=np.float32)
        norm = float(np.linalg.norm(vec))
        if norm <= 1e-8:
            return 0.0
        vec = vec / norm
        best = -1.0
        for cent in self.class_centroids.values():
            c_arr = np.asarray(cent, dtype=np.float32)
            sim = float(np.dot(vec, c_arr))
            if sim > best:
                best = sim
        return round(best, 4)

    def assess_prediction(
        self,
        logits: np.ndarray,
        embedding: Optional[np.ndarray] = None,
        is_crop_stage: bool = False,
    ) -> Dict[str, Any]:
        """Classify a single sample into Supported / Low-confidence / Unknown / Unsupported crop / Expert review."""
        logits_1d = np.asarray(logits, dtype=np.float64).reshape(1, -1)
        probs = softmax_np(logits_1d, temperature=self.temperature)[0]
        order = np.argsort(probs)[::-1]
        top_idx = int(order[0])
        top_prob = float(probs[top_idx])
        second_prob = float(probs[order[1]]) if len(order) > 1 else 0.0
        margin = round(top_prob - second_prob, 4)

        energy = float(compute_energy_score(logits_1d, temperature=self.temperature)[0])
        cos_sim = self.max_centroid_similarity(embedding)
        ood_energy_flag = self.energy_threshold != 0.0 and energy > self.energy_threshold
        ood_embed_flag = cos_sim is not None and cos_sim < self.min_cosine_similarity

        if ood_energy_flag and ood_embed_flag:
            decision = "Unsupported crop" if is_crop_stage else "Unknown condition"
            evidence_tier = "Unknown condition"
            expert_required = True
        elif top_prob < self.low_conf_threshold or ood_energy_flag or ood_embed_flag:
            decision = "Unsupported crop" if is_crop_stage and top_prob < self.low_conf_threshold else "Unknown condition"
            evidence_tier = "Unknown condition" if decision != "Unsupported crop" else "Unsupported crop"
            expert_required = True
        elif top_prob < self.strong_conf_threshold or margin < self.min_top2_margin:
            decision = "Low-confidence prediction"
            evidence_tier = "Possible disease — Expert verification needed"
            expert_required = True
        else:
            decision = "Supported prediction"
            evidence_tier = "Strong visual evidence"
            expert_required = False

        return {
            "probs": probs,
            "top_idx": top_idx,
            "top_prob": round(top_prob, 4),
            "second_prob": round(second_prob, 4),
            "margin": margin,
            "energy_score": round(energy, 4),
            "cosine_similarity": cos_sim,
            "ood_rejected": decision in {"Unknown condition", "Unsupported crop"},
            "status_label": decision,
            "evidence_tier": evidence_tier,
            "expert_verification_required": expert_required,
        }

    def save(self, out_path: Path) -> None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "temperature": self.temperature,
            "energy_threshold": self.energy_threshold,
            "strong_conf_threshold": self.strong_conf_threshold,
            "low_conf_threshold": self.low_conf_threshold,
            "min_top2_margin": self.min_top2_margin,
            "min_cosine_similarity": self.min_cosine_similarity,
            "threshold_version": self.threshold_version,
            "ood_validated": self.ood_validated,
            "class_centroids": self.class_centroids,
        }
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)

    @classmethod
    def load(cls, path: Path) -> "OODCalibrator":
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return cls(**data)
