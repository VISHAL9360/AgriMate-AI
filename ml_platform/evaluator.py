"""Comprehensive single-label, multi-label, calibration, domain-breakdown, and plotting evaluator."""
import csv
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    hamming_loss,
    precision_recall_fscore_support,
    roc_auc_score,
)

try:
    from .calibration_ood import (
        OODCalibrator,
        compute_ece_and_brier,
        compute_risk_coverage_curve,
        plot_reliability_diagram,
        softmax_np,
    )
except ImportError:  # pragma: no cover
    from calibration_ood import (
        OODCalibrator,
        compute_ece_and_brier,
        compute_risk_coverage_curve,
        plot_reliability_diagram,
        softmax_np,
    )


def _plot_confusion_matrix(cm: np.ndarray, class_names: List[str], out_png: Path, title: str) -> str:
    out_png.parent.mkdir(parents=True, exist_ok=True)
    fig_size = max(5.0, min(14.0, len(class_names) * 0.75 + 2.0))
    fig, ax = plt.subplots(figsize=(fig_size, fig_size * 0.85))
    im = ax.imshow(cm, interpolation="nearest", cmap="Greens")
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    ax.set_xticks(np.arange(len(class_names)))
    ax.set_yticks(np.arange(len(class_names)))
    ax.set_xticklabels(class_names, rotation=35, ha="right", fontsize=8)
    ax.set_yticklabels(class_names, fontsize=8)
    thresh = cm.max() / 2.0 if cm.size else 0.0
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(
                j,
                i,
                format(int(cm[i, j]), "d"),
                ha="center",
                va="center",
                color="white" if cm[i, j] > thresh else "black",
                fontsize=8,
            )
    ax.set_ylabel("True Label")
    ax.set_xlabel("Predicted Label")
    ax.set_title(title)
    fig.tight_layout()
    fig.savefig(out_png, dpi=140)
    plt.close(fig)
    return str(out_png)


def _plot_training_curves(history: List[Dict[str, Any]], out_png: Path) -> Optional[str]:
    if not history:
        return None
    out_png.parent.mkdir(parents=True, exist_ok=True)
    epochs = [h["epoch"] for h in history]
    tr_loss = [h["train_loss"] for h in history]
    va_loss = [h["val_loss"] for h in history]
    va_f1 = [h.get("val_macro_f1", 0.0) for h in history]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9.0, 3.8))
    ax1.plot(epochs, tr_loss, label="Train Loss")
    ax1.plot(epochs, va_loss, label="Val Loss")
    ax1.set_title("Loss Curves")
    ax1.set_xlabel("Epoch")
    ax1.legend()

    ax2.plot(epochs, va_f1, color="#15803d", label="Val Macro F1")
    ax2.set_title("Validation Macro F1")
    ax2.set_xlabel("Epoch")
    ax2.set_ylim(0.0, 1.05)
    ax2.legend()

    fig.tight_layout()
    fig.savefig(out_png, dpi=140)
    plt.close(fig)
    return str(out_png)


def evaluate_multiclass_predictions(
    logits: np.ndarray,
    embeddings: Optional[np.ndarray],
    labels: np.ndarray,
    idx_to_class: Dict[int, str],
    out_dir: Path,
    split_label: str = "test",
    calibrator: Optional[OODCalibrator] = None,
    domain_tags: Optional[List[str]] = None,
    sample_paths: Optional[List[str]] = None,
    history: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compute complete Section 15 metrics, per-class CSV, plots, FNR, OOD rate, and error gallery."""
    out_dir.mkdir(parents=True, exist_ok=True)
    temp = calibrator.temperature if calibrator else 1.0
    probs = softmax_np(logits, temperature=temp)
    preds = np.argmax(probs, axis=1)

    num_classes = len(idx_to_class)
    class_indices = sorted(idx_to_class.keys())
    class_names = [idx_to_class[i] for i in class_indices]

    acc = float(accuracy_score(labels, preds)) if len(labels) else 0.0
    macro_f1 = float(f1_score(labels, preds, average="macro", zero_division=0)) if len(labels) else 0.0
    weighted_f1 = float(f1_score(labels, preds, average="weighted", zero_division=0)) if len(labels) else 0.0
    p_cls, r_cls, f1_cls, sup_cls = precision_recall_fscore_support(
        labels, preds, labels=class_indices, zero_division=0
    )

    cm = confusion_matrix(labels, preds, labels=class_indices)
    per_class_rows: List[Dict[str, Any]] = []
    for idx_pos, cid in enumerate(class_indices):
        recall_val = float(r_cls[idx_pos])
        fnr_val = 1.0 - recall_val if int(sup_cls[idx_pos]) > 0 else 0.0
        per_class_rows.append(
            {
                "class_id": cid,
                "class_name": idx_to_class[cid],
                "support": int(sup_cls[idx_pos]),
                "precision": round(float(p_cls[idx_pos]), 4),
                "recall": round(recall_val, 4),
                "f1": round(float(f1_cls[idx_pos]), 4),
                "false_negative_rate": round(fnr_val, 4),
            }
        )

    weak_classes = [r for r in per_class_rows if r["support"] > 0 and (r["recall"] < 0.70 or r["f1"] < 0.70)]

    # Top-3 accuracy
    top3_k = min(3, num_classes)
    top3_preds = np.argsort(probs, axis=1)[:, -top3_k:]
    top3_acc = float(np.mean([labels[i] in top3_preds[i] for i in range(len(labels))])) if len(labels) else 0.0

    # OvR AUROC when all classes appear in labels
    auroc: Optional[float] = None
    try:
        present = np.unique(labels)
        if len(present) >= 2 and len(present) == num_classes:
            auroc = round(float(roc_auc_score(labels, probs, multi_class="ovr")), 4)
    except Exception:
        auroc = None

    cal_metrics = compute_ece_and_brier(probs, labels)
    risk_cov = compute_risk_coverage_curve(probs, labels)

    # OOD / rejection rate on this split if calibrator available
    rejected_count = 0
    if calibrator is not None:
        for i in range(len(logits)):
            emb_i = embeddings[i] if embeddings is not None else None
            assess = calibrator.assess_prediction(logits[i], embedding=emb_i)
            if assess["ood_rejected"]:
                rejected_count += 1

    # Misclassified gallery entries (for error analysis)
    misclassified: List[Dict[str, Any]] = []
    for i in range(len(labels)):
        if int(preds[i]) != int(labels[i]):
            misclassified.append(
                {
                    "sample_index": i,
                    "file_path": sample_paths[i] if sample_paths and i < len(sample_paths) else None,
                    "true_class": idx_to_class.get(int(labels[i]), str(labels[i])),
                    "predicted_class": idx_to_class.get(int(preds[i]), str(preds[i])),
                    "confidence": round(float(np.max(probs[i])), 4),
                }
            )

    # Domain breakdown (controlled_public vs field_like_public vs indian_field vs unseen_region)
    domain_breakdown: Dict[str, Dict[str, Any]] = {}
    if domain_tags and len(domain_tags) == len(labels):
        for dom in sorted(set(domain_tags)):
            mask = np.array([d == dom for d in domain_tags])
            domain_breakdown[dom] = {
                "count": int(np.sum(mask)),
                "accuracy": round(float(accuracy_score(labels[mask], preds[mask])), 4),
                "macro_f1": round(float(f1_score(labels[mask], preds[mask], average="macro", zero_division=0)), 4),
            }

    # Write outputs
    per_class_csv = out_dir / f"{split_label}_per_class_metrics.csv"
    with open(per_class_csv, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["class_id", "class_name", "support", "precision", "recall", "f1", "false_negative_rate"])
        w.writeheader()
        for row in per_class_rows:
            w.writerow(row)

    cm_png = _plot_confusion_matrix(cm, class_names, out_dir / f"{split_label}_confusion_matrix.png", f"Confusion Matrix ({split_label})")
    rel_png = plot_reliability_diagram(probs, labels, out_dir / f"{split_label}_reliability.png", f"Reliability ({split_label})")
    curve_png = _plot_training_curves(history or [], out_dir / "training_curves.png")

    report = {
        "split": split_label,
        "sample_count": int(len(labels)),
        "accuracy": round(acc, 4),
        "macro_precision": round(float(np.mean(p_cls)), 4) if len(p_cls) else 0.0,
        "macro_recall": round(float(np.mean(r_cls)), 4) if len(r_cls) else 0.0,
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "class_support_counts": {r["class_name"]: r["support"] for r in per_class_rows},
        "macro_false_negative_rate": round(float(np.mean([r["false_negative_rate"] for r in per_class_rows])), 4) if per_class_rows else 0.0,
        "top3_accuracy": round(top3_acc, 4),
        "ovr_auroc": auroc,
        "ece": cal_metrics["ece"],
        "brier_score": cal_metrics["brier_score"],
        "risk_coverage_curve": risk_cov,
        "ood_rejection_count": rejected_count,
        "ood_rejection_rate": round(rejected_count / max(1, len(labels)), 4),
        "weak_classes": weak_classes,
        "per_class": per_class_rows,
        "confusion_matrix": cm.tolist(),
        "domain_breakdown": domain_breakdown,
        "misclassified_examples": misclassified[:25],
        "artifacts": {
            "per_class_csv": str(per_class_csv),
            "confusion_matrix_png": cm_png,
            "reliability_png": rel_png,
            "training_curves_png": curve_png,
        },
        "sklearn_text_report": classification_report(labels, preds, labels=class_indices, target_names=class_names, zero_division=0),
    }

    with open(out_dir / f"{split_label}_evaluation.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    return report


def evaluate_multilabel_predictions(
    logits: np.ndarray,
    targets: np.ndarray,
    class_names: List[str],
    thresholds: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    """Evaluate genuine multi-label condition probabilities with per-class thresholds."""
    probs = 1.0 / (1.0 + np.exp(-np.clip(logits, -30, 30)))
    th = thresholds if thresholds is not None else np.full((probs.shape[1],), 0.5)
    preds = (probs >= th).astype(int)

    macro_f1 = float(f1_score(targets, preds, average="macro", zero_division=0))
    micro_f1 = float(f1_score(targets, preds, average="micro", zero_division=0))
    h_loss = float(hamming_loss(targets, preds))
    p_cls, r_cls, f1_cls, sup_cls = precision_recall_fscore_support(targets, preds, zero_division=0)
    per_class = [
        {
            "class_name": class_names[i],
            "threshold": float(th[i]),
            "support": int(sup_cls[i]),
            "precision": round(float(p_cls[i]), 4),
            "recall": round(float(r_cls[i]), 4),
            "f1": round(float(f1_cls[i]), 4),
        }
        for i in range(len(class_names))
    ]
    return {
        "multilabel_mode": True,
        "macro_f1": round(macro_f1, 4),
        "micro_f1": round(micro_f1, 4),
        "hamming_loss": round(h_loss, 4),
        "per_class": per_class,
    }
