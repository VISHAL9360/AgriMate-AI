"""Layer 2 processor: segmentation masks -> quantitative severity + bounding-box -> YOLO export."""
import csv
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image
import yaml

try:
    from ml_platform.localization_severity import (
        check_localization_training_readiness,
        compute_severity_from_segmentation_mask,
    )
except ImportError:  # pragma: no cover
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from ml_platform.localization_severity import (
        check_localization_training_readiness,
        compute_severity_from_segmentation_mask,
    )


IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def _detailed_stage_label(affected_pct: Optional[float]) -> Optional[str]:
    if affected_pct is None:
        return None
    if affected_pct == 0.0:
        return "Healthy (0%)"
    if affected_pct <= 10.0:
        return "Stage 1 - Early / Mild (<=10%)"
    if affected_pct <= 30.0:
        return "Stage 2 - Moderate (10-30%)"
    if affected_pct <= 60.0:
        return "Stage 3 - Advanced / Severe (30-60%)"
    return "Stage 4 - Critical / Necrotic (>60%)"


def process_segmentation_masks(
    masks_search_root: Path,
    out_jsonl_path: Path,
) -> Dict[str, Any]:
    """Scan mask datasets and compute % infected leaf area + early-to-critical stage labels."""
    out_jsonl_path.parent.mkdir(parents=True, exist_ok=True)
    if not masks_search_root.exists():
        out_jsonl_path.write_text("", encoding="utf-8")
        return {
            "status": "no_segmentation_root",
            "masks_processed": 0,
            "stage_counts": {},
            "output_file": str(out_jsonl_path),
        }

    # Walk efficiently while pruning aug_data/images directories to avoid scanning tens of thousands of RGB files
    mask_candidates: List[Path] = []
    for cur_root, dirs, files in os.walk(masks_search_root):
        dirs[:] = sorted(d for d in dirs if d.lower() not in {"aug_data", "images"})
        root_p = Path(cur_root)
        low_parts = {part.lower() for part in root_p.parts}
        in_mask_dir = bool(low_parts & {"mask", "masks", "annotations"})
        for fname in sorted(files):
            fp = root_p / fname
            if fp.suffix.lower() not in IMAGE_EXTS:
                continue
            if in_mask_dir or fp.stem.lower().endswith("_mask"):
                mask_candidates.append(fp)

    records: List[Dict[str, Any]] = []
    stage_counts: Dict[str, int] = {}
    for mp in mask_candidates:
        try:
            arr = np.asarray(Image.open(mp).convert("L"))
            sev = compute_severity_from_segmentation_mask(lesion_mask=arr)
            stage = _detailed_stage_label(sev.get("affected_area_pct"))
            if stage:
                stage_counts[stage] = stage_counts.get(stage, 0) + 1
            records.append(
                {
                    "mask_path": mp.as_posix(),
                    "affected_area_pct": sev.get("affected_area_pct"),
                    "severity": sev.get("severity"),
                    "stage_bucket": stage,
                    "severity_status": sev.get("severity_status"),
                }
            )
        except Exception:
            continue

    with open(out_jsonl_path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")

    return {
        "status": "processed" if records else "no_segmentation_masks_found",
        "masks_processed": len(records),
        "stage_counts": stage_counts,
        "output_file": str(out_jsonl_path),
    }


def _find_image_map(root: Path) -> Dict[str, Path]:
    img_map: Dict[str, Path] = {}
    for p in root.rglob("*"):
        if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
            img_map.setdefault(p.name, p)
            img_map.setdefault(p.stem, p)
    return img_map


def export_detection_boxes_to_yolo(
    search_roots: List[Path],
    yolo_labels_dir: Path,
    detection_data_yaml: Path,
) -> Dict[str, Any]:
    """Convert VOC XML or CSV bounding-box annotations (e.g. PlantDoc, Tomato-Village) into YOLO labels."""
    yolo_labels_dir.mkdir(parents=True, exist_ok=True)
    detection_data_yaml.parent.mkdir(parents=True, exist_ok=True)

    classes: Dict[str, int] = {}
    files_written = 0
    boxes_exported = 0
    sources_used: List[str] = []

    def _cls_id(label: str) -> int:
        clean = label.strip()
        if clean not in classes:
            classes[clean] = len(classes)
        return classes[clean]

    for root in search_roots:
        if not root.exists():
            continue
        image_map: Optional[Dict[str, Path]] = None
        csv_files: List[Path] = []
        xml_files: List[Path] = []
        coco_files: List[Path] = []
        for cur_root, dirs, files in os.walk(root):
            dirs[:] = sorted(d for d in dirs if d.lower() not in {"aug_data", "images", "masks"})
            rp = Path(cur_root)
            for fname in sorted(files):
                low = fname.lower()
                fp = rp / fname
                if low.endswith(".csv"):
                    csv_files.append(fp)
                elif low.endswith(".xml"):
                    xml_files.append(fp)
                elif low.endswith(".json") and ("coco" in low or "annotations" in low):
                    coco_files.append(fp)

        # 1. Handle TensorFlow/PlantDoc style CSV boxes: filename,width,height,class,xmin,ymin,xmax,ymax
        for csv_path in csv_files:
            try:
                with open(csv_path, encoding="utf-8", newline="") as f:
                    reader = csv.DictReader(f)
                    if not reader.fieldnames:
                        continue
                    fset = {c.strip().lower() for c in reader.fieldnames}
                    if not {"filename", "class", "xmin", "ymin", "xmax", "ymax"}.issubset(fset):
                        continue
                    grouped: Dict[str, List[str]] = {}
                    for row in reader:
                        norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
                        fname = norm.get("filename", "")
                        lbl = norm.get("class", "")
                        if not fname or not lbl:
                            continue
                        try:
                            xmin = float(norm["xmin"])
                            ymin = float(norm["ymin"])
                            xmax = float(norm["xmax"])
                            ymax = float(norm["ymax"])
                        except ValueError:
                            continue
                        w = float(norm.get("width") or 0)
                        h = float(norm.get("height") or 0)
                        if w <= 0 or h <= 0:
                            if image_map is None:
                                image_map = _find_image_map(root)
                            if fname in image_map:
                                with Image.open(image_map[fname]) as im:
                                    w, h = float(im.width), float(im.height)
                        if w <= 0 or h <= 0:
                            continue
                        cx = max(0.0, min(1.0, ((xmin + xmax) / 2.0) / w))
                        cy = max(0.0, min(1.0, ((ymin + ymax) / 2.0) / h))
                        bw = max(0.0, min(1.0, (xmax - xmin) / w))
                        bh = max(0.0, min(1.0, (ymax - ymin) / h))
                        if bw <= 0 or bh <= 0:
                            continue
                        cid = _cls_id(lbl)
                        stem = Path(fname).stem
                        grouped.setdefault(stem, []).append(f"{cid} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
                        boxes_exported += 1
                    if grouped:
                        sources_used.append(csv_path.as_posix())
                        for stem, lines in grouped.items():
                            (yolo_labels_dir / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
                            files_written += 1
            except Exception:
                continue

        # 2. Handle Pascal VOC XML box annotations
        for xml_path in xml_files:
            try:
                tree = ET.parse(xml_path)
                el_root = tree.getroot()
                size_el = el_root.find("size")
                if size_el is None:
                    continue
                w = float(size_el.findtext("width") or 0)
                h = float(size_el.findtext("height") or 0)
                if w <= 0 or h <= 0:
                    continue
                fname = el_root.findtext("filename") or xml_path.stem
                stem = Path(fname).stem
                lines: List[str] = []
                for obj in el_root.findall("object"):
                    lbl = obj.findtext("name") or ""
                    bbox = obj.find("bndbox")
                    if not lbl or bbox is None:
                        continue
                    xmin = float(bbox.findtext("xmin") or 0)
                    ymin = float(bbox.findtext("ymin") or 0)
                    xmax = float(bbox.findtext("xmax") or 0)
                    ymax = float(bbox.findtext("ymax") or 0)
                    cx = max(0.0, min(1.0, ((xmin + xmax) / 2.0) / w))
                    cy = max(0.0, min(1.0, ((ymin + ymax) / 2.0) / h))
                    bw = max(0.0, min(1.0, (xmax - xmin) / w))
                    bh = max(0.0, min(1.0, (ymax - ymin) / h))
                    if bw <= 0 or bh <= 0:
                        continue
                    lines.append(f"{_cls_id(lbl)} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
                    boxes_exported += 1
                if lines:
                    (yolo_labels_dir / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
                    files_written += 1
                    if xml_path.parent.as_posix() not in sources_used:
                        sources_used.append(xml_path.parent.as_posix())
            except Exception:
                continue

        # 3. Handle COCO JSON annotations (e.g. PlantSeg coco_annotations.json)
        for coco_path in coco_files:
            try:
                with open(coco_path, encoding="utf-8") as f:
                    coco = json.load(f)
                if not isinstance(coco, dict) or not {"images", "annotations", "categories"}.issubset(coco.keys()):
                    continue
                img_by_id = {im["id"]: im for im in coco.get("images", []) if isinstance(im, dict) and "id" in im}
                cat_by_id = {c["id"]: str(c.get("name", "")) for c in coco.get("categories", []) if isinstance(c, dict) and "id" in c}
                grouped_coco: Dict[str, List[str]] = {}
                for ann in coco.get("annotations", []):
                    if not isinstance(ann, dict):
                        continue
                    im = img_by_id.get(ann.get("image_id"))
                    lbl = cat_by_id.get(ann.get("category_id"), "")
                    bbox = ann.get("bbox")
                    if not im or not lbl or not isinstance(bbox, list) or len(bbox) != 4:
                        continue
                    w = float(im.get("width") or 0)
                    h = float(im.get("height") or 0)
                    if w <= 0 or h <= 0:
                        continue
                    bx, by, bw_px, bh_px = [float(v) for v in bbox]
                    if bw_px <= 0 or bh_px <= 0:
                        continue
                    cx = max(0.0, min(1.0, (bx + bw_px / 2.0) / w))
                    cy = max(0.0, min(1.0, (by + bh_px / 2.0) / h))
                    bw = max(0.0, min(1.0, bw_px / w))
                    bh = max(0.0, min(1.0, bh_px / h))
                    stem = Path(str(im.get("file_name") or im["id"])).stem
                    grouped_coco.setdefault(stem, []).append(f"{_cls_id(lbl)} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
                    boxes_exported += 1
                if grouped_coco:
                    sources_used.append(coco_path.as_posix())
                    for stem, lines in grouped_coco.items():
                        (yolo_labels_dir / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
                        files_written += 1
            except Exception:
                continue

    if classes:
        yaml_payload = {
            "path": str(detection_data_yaml.parent.parent.resolve()),
            "train": "raw/public",
            "val": "raw/public",
            "nc": len(classes),
            "names": {idx: name for name, idx in sorted(classes.items(), key=lambda x: x[1])},
        }
        with open(detection_data_yaml, "w", encoding="utf-8") as f:
            yaml.safe_dump(yaml_payload, f, sort_keys=False)

    readiness = check_localization_training_readiness(detection_data_yaml, yolo_labels_dir)
    return {
        "status": "exported" if boxes_exported > 0 else "no_bounding_boxes_found",
        "files_written": files_written,
        "boxes_exported": boxes_exported,
        "class_count": len(classes),
        "classes": list(classes.keys()),
        "sources_used": sources_used[:20],
        "data_yaml": str(detection_data_yaml) if detection_data_yaml.exists() else None,
        "localization_readiness": readiness,
    }
