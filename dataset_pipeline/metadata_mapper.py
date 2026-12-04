"""Image discovery, explicit label translation, metadata mapping, and JSONL serialization."""
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re
from typing import Any, Dict, Iterable, List, Optional, Tuple

try:
    from .quality import assess_image_quality, cluster_duplicates
    from .schemas import ImageMetadataRecord
except ImportError:  # pragma: no cover
    from quality import assess_image_quality, cluster_duplicates
    from schemas import ImageMetadataRecord


IMAGE_EXTENSIONS_DEFAULT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def load_label_mapping(mapping_path: Path) -> Dict[str, Any]:
    """Load explicit label mapping file; return empty mapping dict if absent."""
    if not mapping_path.exists():
        return {"mappings": {}}
    with open(mapping_path, encoding="utf-8") as f:
        data = json.load(f)
    if "mappings" not in data:
        return {"mappings": data if isinstance(data, dict) else {}}
    return data


def _build_registry_lookups(
    crops: List[Dict[str, Any]],
    conditions: List[Dict[str, Any]],
) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    crop_by_name = {c["crop_name"].lower(): c for c in crops}
    cond_by_id = {c["condition_id"].lower(): c for c in conditions}
    return crop_by_name, cond_by_id


def _load_sidecar_metadata(img_path: Path, folder_meta_cache: Dict[Path, Dict[str, Dict[str, Any]]]) -> Dict[str, Any]:
    """Load optional per-image `.meta.json` or folder `metadata.csv` without assuming missing fields."""
    merged: Dict[str, Any] = {}
    parent = img_path.parent
    if parent not in folder_meta_cache:
        csv_rows: Dict[str, Dict[str, Any]] = {}
        csv_path = parent / "metadata.csv"
        if csv_path.exists():
            with open(csv_path, encoding="utf-8", newline="") as f:
                for row in csv.DictReader(f):
                    key = (row.get("filename") or row.get("file_name") or "").strip()
                    if key:
                        csv_rows[key] = row
        folder_meta_cache[parent] = csv_rows

    if img_path.name in folder_meta_cache[parent]:
        merged.update(folder_meta_cache[parent][img_path.name])

    sidecar = img_path.with_suffix(".meta.json")
    if sidecar.exists():
        with open(sidecar, encoding="utf-8") as f:
            payload = json.load(f)
            if isinstance(payload, dict):
                merged.update(payload)
    return merged


def _stable_image_id(rel_path_str: str) -> str:
    digest = hashlib.sha1(rel_path_str.encode("utf-8")).hexdigest()[:12]
    return f"img_{digest}"


_CHILLI_AUG_PREFIX_RE = re.compile(r"^(?:fliph?-|flipv?-|rotate\d+-)", re.IGNORECASE)
_AUG_SUFFIX_RE = re.compile(
    r"(?:_(?:rotated|flipped|zoomed|blurred|brightened|bright|cropped|gamma|grayscale|inverted|noisy|scaled|sharpened|sheared|shifted)_\d+)+$",
    re.IGNORECASE,
)
_TOMATO_VILLAGE_PATCH_RE = re.compile(r"^(IMG\d+)_\d+$", re.IGNORECASE)


def _infer_augmentation_session_id(img_path: Path) -> Optional[str]:
    """Group pre-augmented suffix variants or same-photo crops so they never leak across splits."""
    low_parts = {part.lower() for part in img_path.parts}
    stem = img_path.stem
    if "chilli_diseases" in low_parts:
        base = _AUG_SUFFIX_RE.sub("", stem).strip()
        if base and base != stem:
            return f"chilli_base:{base.lower()}"
    if "tomato_village" in low_parts:
        m = _TOMATO_VILLAGE_PATCH_RE.match(stem)
        if m:
            return f"tomato_village_photo:{m.group(1)}"
    return None


def _resolve_condition(
    raw_folder_label: str,
    sidecar: Dict[str, Any],
    label_mappings: Dict[str, Any],
    crop_by_name: Dict[str, Dict[str, Any]],
    cond_by_id: Dict[str, Dict[str, Any]],
    source_type: str,
    scope_prefixes: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Translate raw folder or sidecar label ONLY via explicit mappings; never blind-trust folder names."""
    explicit_cond_id = (sidecar.get("condition_id") or "").strip().lower()
    label_mappings_lower = {str(k).lower(): v for k, v in label_mappings.items()}
    mapped = None
    for prefix in scope_prefixes or []:
        scoped = f"{prefix}/{raw_folder_label}"
        mapped = label_mappings.get(scoped) or label_mappings_lower.get(scoped.lower())
        if mapped is not None:
            break
    if mapped is None:
        mapped = label_mappings.get(raw_folder_label) or label_mappings_lower.get(raw_folder_label.lower())

    cond_entry: Optional[Dict[str, Any]] = None
    if explicit_cond_id and explicit_cond_id in cond_by_id:
        cond_entry = cond_by_id[explicit_cond_id]
    elif isinstance(mapped, dict) and mapped.get("condition_id", "").lower() in cond_by_id:
        cond_entry = cond_by_id[mapped["condition_id"].lower()]
    elif isinstance(mapped, str) and mapped.lower() in cond_by_id:
        cond_entry = cond_by_id[mapped.lower()]

    if cond_entry is not None:
        crop_name = cond_entry["affected_crop"]
        crop_entry = crop_by_name.get(crop_name.lower())
        return {
            "crop": crop_name,
            "scientific_crop_name": crop_entry["scientific_name"] if crop_entry else None,
            "condition_type": cond_entry["condition_category"],
            "condition": cond_entry["condition_name"],
            "pathogen": cond_entry.get("causal_organism"),
            "verification_status": "expert_verified" if source_type == "expert_verified" else "unverified",
        }

    if sidecar.get("crop") and sidecar.get("condition"):
        crop_name = str(sidecar["crop"]).strip()
        crop_entry = crop_by_name.get(crop_name.lower())
        return {
            "crop": crop_name,
            "scientific_crop_name": crop_entry["scientific_name"] if crop_entry else None,
            "condition_type": sidecar.get("condition_type", "unknown"),
            "condition": str(sidecar["condition"]).strip(),
            "pathogen": sidecar.get("pathogen"),
            "verification_status": "expert_verified" if source_type == "expert_verified" else "unverified",
        }

    if isinstance(mapped, dict):
        crop_name = mapped.get("crop")
        crop_entry = crop_by_name.get((crop_name or "").lower())
        return {
            "crop": crop_name,
            "scientific_crop_name": crop_entry["scientific_name"] if crop_entry else None,
            "condition_type": mapped.get("condition_type", "unknown"),
            "condition": mapped.get("condition"),
            "pathogen": mapped.get("pathogen"),
            "verification_status": "expert_verified" if source_type == "expert_verified" else "unverified",
        }

    # Unmapped raw folder: never promote raw folder name to confirmed ground truth
    crop_side = sidecar.get("crop")
    crop_entry = crop_by_name.get((crop_side or "").lower())
    return {
        "crop": crop_side,
        "scientific_crop_name": crop_entry["scientific_name"] if crop_entry else None,
        "condition_type": "unknown",
        "condition": None,
        "pathogen": None,
        "verification_status": "unverified",
    }


def scan_and_map_images(
    paths: Dict[str, Path],
    config: Dict[str, Any],
    crops: List[Dict[str, Any]],
    conditions: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Scan configured raw directories, assess quality, dedupe, and emit standardized metadata records."""
    quality_cfg = config.get("quality", {})
    exts = {e.lower() for e in quality_cfg.get("supported_extensions", IMAGE_EXTENSIONS_DEFAULT)}
    dataset_version = str(config.get("dataset_version", "1.0.0"))

    label_doc = load_label_mapping(paths["label_mapping_file"])
    label_mappings = label_doc.get("mappings", {})
    crop_by_name, cond_by_id = _build_registry_lookups(crops, conditions)

    source_roots: List[Tuple[str, Path, str, str]] = [
        ("public_dataset", paths["raw_public"], "unknown_public_origin", "not_applicable_public"),
        ("field_collection", paths["raw_indian_field"], "India", "pending"),
        ("expert_verified", paths["raw_expert_verified"], "India", "obtained"),
    ]
    if paths.get("legacy_train_dataset") and paths["legacy_train_dataset"].exists():
        source_roots.append(
            ("public_dataset", paths["legacy_train_dataset"], "unknown_legacy_dataset", "not_applicable_public")
        )

    records: List[Dict[str, Any]] = []
    folder_meta_cache: Dict[Path, Dict[str, Dict[str, Any]]] = {}
    repo_root = paths["repo_root"]

    for source_type, root_dir, default_geo, default_consent in source_roots:
        if not root_dir.exists():
            continue
        NON_CLASSIFICATION_DIRS = {
            "severity_and_masks",
            "masks",
            "annotations",
            "aug_data",
            "augmentedset",
            "augmented images",
            "augmented images (version 02)",
            "augmented images of nutrient deficient banana leaves",
            "groundnut_leaf_dataset",
            "test_images",
            "variant-b(multilabel classification)",
            "variant-c(object detection)",
            "pests",
            "soil_images",
        }
        import os

        SYNTHETIC_AUG_FILENAME_PREFIXES = (
            "blurred_",
            "brightened_",
            "cropped_",
            "flipped_",
            "gamma_",
            "grayscale_",
            "inverted_",
            "noisy_",
            "rotated_",
            "scaled_",
            "sharpened_",
            "sheared_",
            "shifted_",
            "zoomed_",
        )
        files = []
        for cur_root, dirs, fnames in os.walk(root_dir):
            dirs[:] = sorted(d for d in dirs if d.lower() not in NON_CLASSIFICATION_DIRS)
            cur_p = Path(cur_root)
            low_parts = {part.lower() for part in cur_p.parts}
            is_citrus_dataset = "citrus_leaf" in low_parts
            is_chilli_dataset = "chilli_diseases" in low_parts
            for fname in sorted(fnames):
                low_name = fname.lower()
                if is_citrus_dataset and low_name.startswith(SYNTHETIC_AUG_FILENAME_PREFIXES):
                    continue
                if is_chilli_dataset and (
                    low_name.startswith(SYNTHETIC_AUG_FILENAME_PREFIXES) or _CHILLI_AUG_PREFIX_RE.match(low_name)
                ):
                    continue
                p = cur_p / fname
                if p.suffix.lower() in exts or p.suffix.lower() in {".txt", ".corrupt", ".bin"}:
                    files.append(p)
        for img_path in files:
            # Skip non-image sidecars explicitly
            if img_path.name.endswith(".meta.json") or img_path.suffix.lower() in {".json", ".csv", ".jsonl", ".xml", ".md"}:
                continue
            rel = img_path.relative_to(repo_root) if img_path.is_relative_to(repo_root) else img_path
            rel_str = rel.as_posix()
            raw_folder_label = img_path.parent.name
            rel_sub = img_path.relative_to(root_dir).parts if img_path.is_relative_to(root_dir) else ()
            scope_prefixes = list(dict.fromkeys([
                *(rel_sub[:-2] if len(rel_sub) >= 3 else ()),
                *( [rel_sub[0]] if len(rel_sub) > 1 else [] ),
                img_path.parent.parent.name,
            ]))
            sidecar = _load_sidecar_metadata(img_path, folder_meta_cache)
            q = assess_image_quality(img_path, quality_cfg)
            # If file extension isn't image and isn't explicitly placed as broken image sample, skip README/notes
            if img_path.suffix.lower() not in exts and img_path.suffix.lower() != ".corrupt":
                continue

            resolved = _resolve_condition(
                raw_folder_label=raw_folder_label,
                sidecar=sidecar,
                label_mappings=label_mappings,
                crop_by_name=crop_by_name,
                cond_by_id=cond_by_id,
                source_type=source_type,
                scope_prefixes=scope_prefixes,
            )

            # Determine dataset source subfolder if under raw/public/<dataset_name>/...
            source_ref = sidecar.get("source_reference")
            if not source_ref and img_path.is_relative_to(root_dir):
                rel_sub = img_path.relative_to(root_dir).parts
                source_ref = f"{source_type}:{rel_sub[0]}" if len(rel_sub) > 1 else source_type

            weather_payload = sidecar.get("weather") if isinstance(sidecar.get("weather"), dict) else {}
            model = ImageMetadataRecord(
                image_id=_stable_image_id(rel_str),
                file_path=rel_str,
                crop=resolved["crop"],
                scientific_crop_name=resolved["scientific_crop_name"],
                variety=sidecar.get("variety"),
                condition_type=resolved["condition_type"],
                condition=resolved["condition"],
                pathogen=resolved["pathogen"],
                plant_part=sidecar.get("plant_part"),
                state=sidecar.get("state"),
                district=sidecar.get("district"),
                village_or_area=sidecar.get("village_or_area"),
                season=sidecar.get("season"),
                growth_stage=sidecar.get("growth_stage"),
                collection_date=sidecar.get("collection_date"),
                weather=weather_payload,
                lighting=sidecar.get("lighting"),
                camera_device=sidecar.get("camera_device") or q.get("camera_device"),
                image_quality=q["image_quality"],
                quality_issues=q["quality_issues"],
                verification_status=resolved["verification_status"],
                annotator=sidecar.get("annotator"),
                source_type=source_type,
                source_reference=source_ref,
                geographic_origin=sidecar.get("geographic_origin") or default_geo,
                license=sidecar.get("license"),
                consent_status=sidecar.get("consent_status") or default_consent,
                dataset_version=dataset_version,
                plant_id=sidecar.get("plant_id"),
                farm_id=sidecar.get("farm_id"),
                session_id=sidecar.get("session_id") or _infer_augmentation_session_id(img_path),
                sha256=q["sha256"],
                dhash=q["dhash"],
                width=q["width"],
                height=q["height"],
                blur_score=q["blur_score"],
                brightness=q["brightness"],
                contrast_std=q["contrast_std"],
            )
            records.append(model.model_dump())

    hamming_threshold = int(quality_cfg.get("near_duplicate_hamming_threshold", 6))
    records, duplicate_rows = cluster_duplicates(records, hamming_threshold=hamming_threshold)
    return records, duplicate_rows


def write_metadata_jsonl(records: Iterable[Dict[str, Any]], out_path: Path) -> None:
    """Write ImageMetadataRecord dicts cleanly as JSON Lines."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        for rec in records:
            validated = ImageMetadataRecord(**rec).model_dump()
            f.write(json.dumps(validated, ensure_ascii=False) + "\n")


def summarize_class_distribution(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Aggregate crop/condition counts split by verification and quality status."""
    buckets: Dict[Tuple[str, str, str], Counter] = {}
    for rec in records:
        key = (
            rec.get("crop") or "Unknown",
            rec.get("condition") or "Unmapped / Unknown",
            rec.get("condition_type") or "unknown",
        )
        c = buckets.setdefault(key, Counter())
        c["total_images"] += 1
        if rec.get("image_quality") == "Acceptable":
            c["acceptable_images"] += 1
        elif rec.get("image_quality") == "Needs review":
            c["needs_review_images"] += 1
        else:
            c["unusable_images"] += 1

        if rec.get("verification_status") in {"expert_verified", "adjudicated"}:
            c["verified_images"] += 1
        if rec.get("source_type") in {"field_collection", "expert_verified"} or (
            isinstance(rec.get("geographic_origin"), str) and "india" in rec["geographic_origin"].lower()
        ):
            c["indian_field_images"] += 1

    rows: List[Dict[str, Any]] = []
    for (crop, cond, ctype), counts in sorted(buckets.items()):
        rows.append(
            {
                "crop": crop,
                "condition": cond,
                "condition_type": ctype,
                **{k: counts[k] for k in ("total_images", "acceptable_images", "needs_review_images", "unusable_images", "verified_images", "indian_field_images")},
            }
        )
    return rows
