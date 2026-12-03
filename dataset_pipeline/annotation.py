"""Expert annotation storage, CVAT XML import, disagreement flagging, and pseudo-label protection."""
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import xml.etree.ElementTree as ET

try:
    from .schemas import ConditionCategory, ExpertAnnotationEvent, ExpertAnnotationRecord
except ImportError:  # pragma: no cover
    from schemas import ConditionCategory, ExpertAnnotationEvent, ExpertAnnotationRecord


PSEUDO_LABEL_MARKERS = ("pseudo", "auto_model", "model_predicted", "synthetic_label")


def is_pseudo_annotator(annotator_id: str) -> bool:
    """Reject pseudo-label or automated model IDs as human expert ground truth."""
    low = (annotator_id or "").strip().lower()
    return not low or any(m in low for m in PSEUDO_LABEL_MARKERS)


def load_annotations_jsonl(annotations_file: Path) -> List[Dict[str, Any]]:
    """Read stored expert annotation records from JSONL if present."""
    if not annotations_file.exists():
        return []
    out: List[Dict[str, Any]] = []
    with open(annotations_file, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                out.append(json.loads(line))
    return out


def save_annotations_jsonl(records: List[Dict[str, Any]], annotations_file: Path) -> None:
    """Persist validated expert annotation records as JSONL."""
    annotations_file.parent.mkdir(parents=True, exist_ok=True)
    with open(annotations_file, "w", encoding="utf-8") as f:
        for rec in records:
            validated = ExpertAnnotationRecord(**rec).model_dump()
            f.write(json.dumps(validated, ensure_ascii=False) + "\n")


def append_expert_annotation(
    existing_records: List[Dict[str, Any]],
    image_id: str,
    annotator_id: str,
    label: str,
    condition_type: ConditionCategory,
    confidence: float,
    evidence_reference: Optional[str] = None,
    reviewer_status: str = "pending",
    reviewer_comments: Optional[str] = None,
    timestamp: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Create or version-increment a human expert annotation, preserving full history."""
    if is_pseudo_annotator(annotator_id):
        raise ValueError(
            f"Pseudo-label annotator '{annotator_id}' cannot be recorded as confirmed expert annotation."
        )

    ts = timestamp or datetime.now(timezone.utc).isoformat()
    event = ExpertAnnotationEvent(
        annotator_id=annotator_id,
        timestamp=ts,
        label=label,
        condition_type=condition_type,
        confidence=confidence,
        evidence_reference=evidence_reference,
    )

    prior_for_pair = [
        r for r in existing_records
        if r["image_id"] == image_id and r["annotator_id"] == annotator_id
    ]
    next_version = (max(r.get("version", 1) for r in prior_for_pair) + 1) if prior_for_pair else 1
    prior_history = list(prior_for_pair[-1].get("history", [])) if prior_for_pair else []
    prior_history.append(event.model_dump())

    new_rec = ExpertAnnotationRecord(
        image_id=image_id,
        annotator_id=annotator_id,
        timestamp=ts,
        label=label,
        condition_type=condition_type,
        confidence=confidence,
        evidence_reference=evidence_reference,
        reviewer_status=reviewer_status,
        reviewer_comments=reviewer_comments,
        version=next_version,
        history=prior_history,
    ).model_dump()

    return [*existing_records, new_rec]


def resolve_image_annotations(annotations: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Resolve per-image annotations, detecting multi-annotator disagreement cleanly."""
    by_image: Dict[str, List[Dict[str, Any]]] = {}
    for rec in annotations:
        if is_pseudo_annotator(rec.get("annotator_id", "")):
            continue
        by_image.setdefault(rec["image_id"], []).append(rec)

    resolved: Dict[str, Dict[str, Any]] = {}
    for image_id, entries in by_image.items():
        # Latest annotation per annotator
        latest_by_annotator: Dict[str, Dict[str, Any]] = {}
        for item in entries:
            aid = item["annotator_id"]
            prev = latest_by_annotator.get(aid)
            if prev is None or (item.get("version", 1), item.get("timestamp", "")) >= (
                prev.get("version", 1),
                prev.get("timestamp", ""),
            ):
                latest_by_annotator[aid] = item

        latest_list = list(latest_by_annotator.values())
        approved = [e for e in latest_list if e.get("reviewer_status") == "approved"]
        rejected = [e for e in latest_list if e.get("reviewer_status") == "rejected"]
        unique_labels = {(e["label"], e["condition_type"]) for e in latest_list}

        if approved and len({(a["label"], a["condition_type"]) for a in approved}) == 1:
            chosen = max(approved, key=lambda e: (e.get("version", 1), e.get("timestamp", "")))
            status = "adjudicated" if len(unique_labels) > 1 else "expert_verified"
            resolved[image_id] = {
                "condition": chosen["label"],
                "condition_type": chosen["condition_type"],
                "annotator": chosen["annotator_id"],
                "verification_status": status,
                "disagreement_count": len(unique_labels),
            }
        elif len(unique_labels) > 1:
            resolved[image_id] = {
                "condition": None,
                "condition_type": "unknown",
                "annotator": ",".join(sorted(latest_by_annotator.keys())),
                "verification_status": "needs_adjudication",
                "disagreement_count": len(unique_labels),
            }
        elif len(rejected) == len(latest_list):
            resolved[image_id] = {
                "condition": None,
                "condition_type": "unknown",
                "annotator": latest_list[0]["annotator_id"],
                "verification_status": "rejected",
                "disagreement_count": 1,
            }
        else:
            chosen = max(latest_list, key=lambda e: (e.get("version", 1), e.get("timestamp", "")))
            resolved[image_id] = {
                "condition": chosen["label"],
                "condition_type": chosen["condition_type"],
                "annotator": chosen["annotator_id"],
                "verification_status": "pending",
                "disagreement_count": 1,
            }
    return resolved


def import_cvat_xml(xml_path: Path) -> Dict[str, Any]:
    """Parse CVAT XML 1.1 image tags and bounding boxes into structured records."""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    parsed_images: List[Dict[str, Any]] = []
    for img_el in root.findall(".//image"):
        name = img_el.attrib.get("name", "")
        width = int(float(img_el.attrib.get("width", 0) or 0))
        height = int(float(img_el.attrib.get("height", 0) or 0))
        boxes: List[Dict[str, Any]] = []
        for box in img_el.findall("box"):
            boxes.append(
                {
                    "label": box.attrib.get("label"),
                    "xtl": float(box.attrib.get("xtl", 0.0)),
                    "ytl": float(box.attrib.get("ytl", 0.0)),
                    "xbr": float(box.attrib.get("xbr", 0.0)),
                    "ybr": float(box.attrib.get("ybr", 0.0)),
                    "occluded": box.attrib.get("occluded", "0") == "1",
                }
            )
        tags = [t.attrib.get("label") for t in img_el.findall("tag") if t.attrib.get("label")]
        parsed_images.append({"name": name, "width": width, "height": height, "boxes": boxes, "tags": tags})
    return {"source_xml": str(xml_path), "images": parsed_images}


def apply_annotations_to_metadata(
    metadata_records: List[Dict[str, Any]],
    annotations_dir: Path,
    cond_by_name_or_id: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Apply resolved expert annotations onto image metadata without ever elevating pseudo-labels."""
    cls_file = annotations_dir / "classification" / "expert_annotations.jsonl"
    annotations = load_annotations_jsonl(cls_file)
    resolved = resolve_image_annotations(annotations)
    cond_lookup = cond_by_name_or_id or {}

    stats = {"expert_verified": 0, "adjudicated": 0, "needs_adjudication": 0, "rejected": 0, "pending": 0}
    updated: List[Dict[str, Any]] = []
    for rec in metadata_records:
        copy_rec = dict(rec)
        res = resolved.get(copy_rec["image_id"])
        if res is not None:
            vstatus = res["verification_status"]
            stats[vstatus] = stats.get(vstatus, 0) + 1
            copy_rec["verification_status"] = vstatus
            copy_rec["annotator"] = res["annotator"]
            if vstatus in {"expert_verified", "adjudicated"} and res["condition"]:
                copy_rec["condition"] = res["condition"]
                copy_rec["condition_type"] = res["condition_type"]
                matched = cond_lookup.get(res["condition"].lower())
                if matched:
                    copy_rec["crop"] = matched.get("affected_crop") or copy_rec.get("crop")
                    copy_rec["pathogen"] = matched.get("causal_organism")
            elif vstatus in {"needs_adjudication", "rejected"}:
                copy_rec["condition"] = None
                copy_rec["condition_type"] = "unknown"
        updated.append(copy_rec)
    return updated, stats
