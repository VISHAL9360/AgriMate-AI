"""Optional lesion localization (YOLO) & independent severity estimation (NEVER confidence-derived)."""
from pathlib import Path
from typing import Any, Dict, List, Optional
import xml.etree.ElementTree as ET

import numpy as np

try:
    from ultralytics import YOLO

    ULTRALYTICS_AVAILABLE = True
except ImportError:  # pragma: no cover
    YOLO = None
    ULTRALYTICS_AVAILABLE = False


MINIMUM_ACTIVATION_REQUIREMENTS = {
    "localization": [
        ">= 50 human-verified CVAT/YOLO bounding-box annotated images per target condition",
        "Held-out grouped test mAP@0.5 evaluation >= 0.50",
        "Visual review of predicted lesion boxes on real cluttered field backgrounds",
    ],
    "severity": [
        "Expert-annotated % leaf area damaged segmentation masks OR dedicated verified severity labels",
        "Validated mask IoU/Dice or severity macro F1 benchmark (never classifier softmax confidence)",
    ],
}


def convert_cvat_boxes_to_yolo(
    cvat_xml_path: Path,
    class_to_id: Dict[str, int],
    labels_out_dir: Path,
) -> Dict[str, Any]:
    """Export normalized YOLO detection .txt labels strictly from human-annotated CVAT XML."""
    tree = ET.parse(cvat_xml_path)
    root = tree.getroot()
    labels_out_dir.mkdir(parents=True, exist_ok=True)
    written = 0
    boxes_total = 0

    for img_el in root.findall(".//image"):
        name = Path(img_el.attrib.get("name", "")).stem
        w = max(1.0, float(img_el.attrib.get("width", 1.0)))
        h = max(1.0, float(img_el.attrib.get("height", 1.0)))
        lines: List[str] = []
        for box in img_el.findall("box"):
            lbl = box.attrib.get("label", "")
            if lbl not in class_to_id:
                continue
            xtl = float(box.attrib.get("xtl", 0.0))
            ytl = float(box.attrib.get("ytl", 0.0))
            xbr = float(box.attrib.get("xbr", 0.0))
            ybr = float(box.attrib.get("ybr", 0.0))
            cx = ((xtl + xbr) / 2.0) / w
            cy = ((ytl + ybr) / 2.0) / h
            bw = max(0.0, (xbr - xtl) / w)
            bh = max(0.0, (ybr - ytl) / h)
            lines.append(f"{class_to_id[lbl]} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
            boxes_total += 1
        if name:
            (labels_out_dir / f"{name}.txt").write_text("\n".join(lines), encoding="utf-8")
            written += 1

    return {"files_written": written, "boxes_exported": boxes_total}


def compute_mask_iou_and_dice(pred_mask: np.ndarray, true_mask: np.ndarray) -> Dict[str, float]:
    """Compute binary segmentation IoU and Dice coefficients."""
    p = np.asarray(pred_mask).astype(bool)
    t = np.asarray(true_mask).astype(bool)
    if p.shape != t.shape:
        raise ValueError(f"Mask shape mismatch: pred={p.shape} vs true={t.shape}")
    inter = int(np.sum(p & t))
    union = int(np.sum(p | t))
    denom = int(np.sum(p)) + int(np.sum(t))
    iou = inter / union if union > 0 else 1.0
    dice = (2.0 * inter) / denom if denom > 0 else 1.0
    return {"iou": round(float(iou), 4), "dice": round(float(dice), 4)}


def predict_localization(
    detector_weights_path: Optional[Path] = None,
    eval_verified: bool = False,
) -> Dict[str, Any]:
    """Clean interface for disease localization; returns Localization unavailable until trained & verified."""
    if not detector_weights_path or not detector_weights_path.exists() or not eval_verified:
        return {
            "localization_available": False,
            "localization_status": "Localization unavailable",
            "boxes": [],
            "message": "No validated object detection or segmentation model is trained for lesion localization.",
            "activation_requirements": MINIMUM_ACTIVATION_REQUIREMENTS["localization"],
        }
    return {
        "localization_available": True,
        "localization_status": "validated_detector_ready",
        "weights_path": str(detector_weights_path),
    }


def compute_severity_from_segmentation_mask(
    lesion_mask: Optional[np.ndarray],
    leaf_mask: Optional[np.ndarray] = None,
    lesion_count: Optional[int] = None,
) -> Dict[str, Any]:
    """Compute severity strictly from validated lesion segmentation masks; NEVER from classifier confidence."""
    if lesion_mask is None:
        return {
            "severity": None,
            "severity_status": "Severity unavailable",
            "affected_area_pct": None,
            "lesion_count": None,
            "message": "Requires expert assessment or segmentation mask annotations; classifier confidence is never used as severity.",
            "activation_requirements": MINIMUM_ACTIVATION_REQUIREMENTS["severity"],
        }

    lesion_arr = np.asarray(lesion_mask)
    if lesion_arr.ndim != 2 or lesion_arr.size == 0:
        raise ValueError(f"lesion_mask must be a non-empty 2D array; got shape {lesion_arr.shape}.")
    lesion_bool = lesion_arr > 0

    if leaf_mask is not None:
        leaf_arr = np.asarray(leaf_mask)
        if leaf_arr.shape != lesion_arr.shape:
            raise ValueError(f"Mask shape mismatch: lesion={lesion_arr.shape} vs leaf={leaf_arr.shape}.")
        leaf_bool = leaf_arr > 0
        leaf_pixels = int(np.sum(leaf_bool))
        affected_pixels = int(np.sum(lesion_bool & leaf_bool))
    else:
        leaf_pixels = int(lesion_bool.size)
        affected_pixels = int(np.sum(lesion_bool))

    if leaf_pixels == 0:
        return {
            "severity": None,
            "severity_status": "Requires expert assessment",
            "affected_area_pct": None,
            "lesion_count": lesion_count,
            "message": "No valid leaf area pixels found in segmentation mask.",
        }

    pct = round((affected_pixels / leaf_pixels) * 100.0, 2)
    if pct == 0.0:
        cat = "Healthy"
    elif pct <= 10.0:
        cat = "Mild"
    elif pct <= 30.0:
        cat = "Moderate"
    else:
        cat = "Severe"

    return {
        "severity": cat,
        "severity_status": "validated_segmentation_estimate",
        "affected_area_pct": pct,
        "lesion_count": lesion_count,
        "message": f"Estimated from lesion segmentation mask ({pct}% of visible leaf area).",
    }


def check_localization_training_readiness(yolo_data_yaml: Optional[Path], labels_dir: Optional[Path]) -> Dict[str, Any]:
    """Verify Ultralytics availability and real annotated bounding-box files before starting localization training."""
    label_files = list(labels_dir.glob("*.txt")) if labels_dir and labels_dir.exists() else []
    non_empty = [p for p in label_files if p.stat().st_size > 0]
    ready = ULTRALYTICS_AVAILABLE and bool(yolo_data_yaml and yolo_data_yaml.exists()) and len(non_empty) >= 10
    return {
        "ultralytics_available": ULTRALYTICS_AVAILABLE,
        "data_yaml_exists": bool(yolo_data_yaml and yolo_data_yaml.exists()),
        "annotated_label_files": len(non_empty),
        "ready_for_training": ready,
        "note": (
            "Ready for YOLO detection/segmentation training."
            if ready
            else "Skipped localization training: bounding-box or mask annotations unavailable (<10 labeled samples)."
        ),
    }
