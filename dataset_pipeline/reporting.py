"""Dataset quality, provenance, coverage matrix CSV, and markdown report generation."""
from collections import Counter
import csv
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

try:
    from .metadata_mapper import summarize_class_distribution
    from .schemas import CoverageMatrixRow
except ImportError:  # pragma: no cover
    from metadata_mapper import summarize_class_distribution
    from schemas import CoverageMatrixRow


def build_quality_and_provenance_reports(
    paths: Dict[str, Path],
    records: List[Dict[str, Any]],
    duplicate_rows: List[Dict[str, Any]],
    split_summary: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]]]:
    """Compute dataset quality, class distribution, duplicate, and provenance reports."""
    quality_counts = Counter(r.get("image_quality", "Needs review") for r in records)
    issue_counts: Counter = Counter()
    for r in records:
        for iss in r.get("quality_issues", []):
            issue_counts[iss.split(":", 1)[0]] += 1

    blur_scores = [r["blur_score"] for r in records if r.get("blur_score") is not None]
    brightness_vals = [r["brightness"] for r in records if r.get("brightness") is not None]
    metadata_fields = ("variety", "plant_part", "state", "district", "season", "growth_stage", "collection_date", "lighting")
    missing_counts = {
        fld: sum(1 for r in records if not r.get(fld)) for fld in metadata_fields
    }

    quality_report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "total_images_scanned": len(records),
        "quality_counts": {
            "Acceptable": quality_counts.get("Acceptable", 0),
            "Needs review": quality_counts.get("Needs review", 0),
            "Unusable": quality_counts.get("Unusable", 0),
        },
        "quality_issue_breakdown": dict(issue_counts),
        "duplicate_clusters_count": len({r["duplicate_cluster_id"] for r in records if r.get("duplicate_cluster_id")}),
        "duplicate_pairs_count": len(duplicate_rows),
        "exact_duplicate_pairs_count": sum(1 for d in duplicate_rows if d.get("duplicate_type") == "exact_sha256"),
        "near_duplicate_pairs_count": sum(1 for d in duplicate_rows if d.get("duplicate_type") == "near_dhash"),
        "blur_score_summary": {
            "min": min(blur_scores) if blur_scores else None,
            "max": max(blur_scores) if blur_scores else None,
            "mean": round(sum(blur_scores) / len(blur_scores), 2) if blur_scores else None,
        },
        "brightness_summary": {
            "min": min(brightness_vals) if brightness_vals else None,
            "max": max(brightness_vals) if brightness_vals else None,
            "mean": round(sum(brightness_vals) / len(brightness_vals), 2) if brightness_vals else None,
        },
        "missing_metadata_counts": missing_counts,
        "split_leakage_check": split_summary.get("leakage_check", {}),
    }

    provenance_report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "total_images": len(records),
        "by_source_type": dict(Counter(r.get("source_type") or "unknown" for r in records)),
        "by_geographic_origin": dict(Counter(r.get("geographic_origin") or "unknown" for r in records)),
        "by_verification_status": dict(Counter(r.get("verification_status") or "pending" for r in records)),
        "by_consent_status": dict(Counter(r.get("consent_status") or "pending" for r in records)),
        "by_state": dict(Counter(r.get("state") or "unspecified" for r in records)),
        "by_license": dict(Counter(r.get("license") or "unspecified" for r in records)),
    }

    class_dist = summarize_class_distribution(records)
    reports_dir = paths["reports_root"]
    reports_dir.mkdir(parents=True, exist_ok=True)

    with open(reports_dir / "dataset_quality_report.json", "w", encoding="utf-8") as f:
        json.dump(quality_report, f, indent=2, ensure_ascii=False)
    with open(reports_dir / "provenance_report.json", "w", encoding="utf-8") as f:
        json.dump(provenance_report, f, indent=2, ensure_ascii=False)

    # Write class_distribution.csv
    cd_cols = [
        "crop", "condition", "condition_type", "total_images",
        "acceptable_images", "needs_review_images", "unusable_images",
        "verified_images", "indian_field_images",
    ]
    with open(reports_dir / "class_distribution.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cd_cols)
        w.writeheader()
        for row in class_dist:
            w.writerow(row)

    # Write duplicate_report.csv
    dup_cols = [
        "cluster_id", "duplicate_type", "canonical_image_id", "canonical_path",
        "duplicate_image_id", "duplicate_path", "hamming_distance",
    ]
    with open(reports_dir / "duplicate_report.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=dup_cols)
        w.writeheader()
        for row in duplicate_rows:
            w.writerow(row)

    return quality_report, provenance_report, class_dist


def build_coverage_matrix(
    paths: Dict[str, Path],
    crops: List[Dict[str, Any]],
    conditions: List[Dict[str, Any]],
    records: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Generate AGRIMATE_DATASET_COVERAGE.csv strictly from actual image & verified annotation counts."""
    crop_sci = {c["crop_name"].lower(): c["scientific_name"] for c in crops}

    matched_by_key: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
    for rec in records:
        if rec.get("image_quality") == "Unusable":
            continue
        c = (rec.get("crop") or "").strip().lower()
        cond = (rec.get("condition") or "").strip().lower()
        if c and cond:
            matched_by_key.setdefault((c, cond), []).append(rec)

    rows: List[Dict[str, Any]] = []
    for cond in conditions:
        crop_name = cond["affected_crop"]
        cond_name = cond["condition_name"]
        sci_name = crop_sci.get(crop_name.lower(), cond.get("scientific_name") or "Unknown")
        recs = matched_by_key.get((crop_name.lower(), cond_name.lower()), [])

        available = len(recs)
        verified = sum(1 for r in recs if r.get("verification_status") in {"expert_verified", "adjudicated"})
        indian_recs = [
            r for r in recs
            if r.get("source_type") in {"field_collection", "expert_verified"}
            or (isinstance(r.get("geographic_origin"), str) and "india" in r["geographic_origin"].lower())
        ]
        indian_states = sorted({r["state"] for r in indian_recs if r.get("state")})
        seasons = sorted({r["season"] for r in recs if r.get("season")})
        varieties = sorted({r["variety"] for r in recs if r.get("variety")})
        sources = sorted({r.get("source_reference") or r.get("source_type") for r in recs if r.get("source_type")})

        if available == 0:
            readiness = "Data unavailable"
            geo_div = "None (0 local images)"
            season_div = "None (0 local images)"
            var_cov = "None (0 local images)"
            ann_qual = "None (0 images)"
            src_str = "None locally (see public_datasets_inventory.json)"
            lims = "; ".join(cond.get("diagnostic_limitations", [])) or "No images ingested yet."
        elif verified == 0:
            readiness = "Needs verification"
            geo_div = f"{len(indian_states)} Indian state(s)" if indian_states else f"{len({r.get('geographic_origin') or 'unknown' for r in recs})} non-Indian/untagged origin(s)"
            season_div = ", ".join(seasons) if seasons else "Unspecified"
            var_cov = ", ".join(varieties) if varieties else "Unspecified"
            ann_qual = "Unverified folder/public labels only"
            src_str = ", ".join(sources)
            lims = "Lacks expert verification"
        elif verified < 20 or len(indian_recs) == 0:
            readiness = "Requires more field data"
            geo_div = f"{len(indian_states)} Indian state(s): {', '.join(indian_states)}" if indian_states else "No Indian field samples yet"
            season_div = ", ".join(seasons) if seasons else "Single/unspecified season"
            var_cov = ", ".join(varieties) if varieties else "Unspecified"
            ann_qual = f"{verified}/{available} expert-verified"
            src_str = ", ".join(sources)
            lims = "Insufficient verified Indian field sample volume for training"
        elif len(indian_states) < 2 or verified < 50:
            readiness = "Ready for baseline training"
            geo_div = f"{len(indian_states)} Indian state(s): {', '.join(indian_states)}"
            season_div = ", ".join(seasons) if seasons else "Single/unspecified season"
            var_cov = ", ".join(varieties) if varieties else "Limited"
            ann_qual = f"{verified}/{available} expert-verified"
            src_str = ", ".join(sources)
            lims = "Suitable for baseline only; expand multi-state field coverage"
        else:
            readiness = "Ready for advanced training"
            geo_div = f"{len(indian_states)} Indian state(s): {', '.join(indian_states)}"
            season_div = ", ".join(seasons) if seasons else "Multiple"
            var_cov = ", ".join(varieties) if varieties else "Multiple"
            ann_qual = f"{verified}/{available} expert-verified"
            src_str = ", ".join(sources)
            lims = "; ".join(cond.get("diagnostic_limitations", [])) or "Monitor seasonal drift"

        row_model = CoverageMatrixRow(
            crop=crop_name,
            scientific_name=sci_name,
            disease_or_condition=cond_name,
            condition_type=cond["condition_category"],
            indian_region_relevance=", ".join(cond.get("relevant_indian_regions", [])) or "All India",
            available_image_count=available,
            verified_image_count=verified,
            geographic_diversity=geo_div,
            season_diversity=season_div,
            variety_coverage=var_cov,
            annotation_quality=ann_qual,
            dataset_source=src_str,
            training_readiness=readiness,
            known_limitations=lims,
        )
        rows.append(row_model.model_dump())

    cols = list(CoverageMatrixRow.model_fields.keys())
    for out_path in (paths["reports_root"] / "dataset_coverage.csv", paths["repo_root"] / "AGRIMATE_DATASET_COVERAGE.csv"):
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=cols)
            writer.writeheader()
            for r in rows:
                writer.writerow(r)
    return rows


def write_markdown_deliverables(
    paths: Dict[str, Path],
    public_inventory: List[Dict[str, Any]],
    source_audit: Dict[str, Any],
    quality_report: Dict[str, Any],
    provenance_report: Dict[str, Any],
    split_summary: Dict[str, Any],
    coverage_rows: List[Dict[str, Any]],
) -> None:
    """Write human-readable inventory, quality, and split reports directly from verified outputs."""
    repo_root = paths["repo_root"]

    # 1. AGRIMATE_PUBLIC_DATASETS_INVENTORY.md
    inv_lines = [
        "# AgriMate Public Datasets Inventory",
        "",
        f"> **Generated:** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        f"> **Disk Check (`data_root`):** {source_audit['disk_check']['free_gb']} GB free of {source_audit['disk_check']['total_gb']} GB",
        "",
        "Each dataset below has been audited for Indian agricultural relevance, license clarity, duplicate risk, and external validation suitability. None are claimed to be present locally unless verified in `AGRIMATE_DATA/raw/public/`.",
        "",
        "| Dataset | Origin | Indian Field Data? | License | Reported Scale | Duplicate Risk | Local Status | External Validation Suitability |",
        "|---|---|---|---|---|---|---|---|",
    ]
    local_map = {d["dataset_name"]: d["local_status"] for d in source_audit.get("public_dataset_audit", [])}
    for ds in public_inventory:
        inv_lines.append(
            f"| **{ds['dataset_name']}** ({ds['source']}) | {ds['geographic_origin']} | "
            f"{'Yes' if ds['is_indian_field_data'] else 'No'} | {ds['license']} | "
            f"{ds['number_of_images']} | {ds['duplicate_risk']} | "
            f"{local_map.get(ds['dataset_name'], ds.get('local_status', 'not_downloaded'))} | "
            f"{ds['external_validation_suitability']} |"
        )
    inv_lines.extend(["", "## Key Limitations Per Dataset", ""])
    for ds in public_inventory:
        inv_lines.append(f"### {ds['dataset_name']}")
        inv_lines.append(f"- **Download Location:** `{ds['download_location']}`")
        inv_lines.append(f"- **Training Suitability:** {ds['training_suitability']}")
        for lim in ds["known_limitations"]:
            inv_lines.append(f"- {lim}")
        inv_lines.append("")
    (repo_root / "AGRIMATE_PUBLIC_DATASETS_INVENTORY.md").write_text("\n".join(inv_lines), encoding="utf-8")

    # 2. AGRIMATE_DATA_QUALITY_REPORT.md
    total = quality_report["total_images_scanned"]
    qc = quality_report["quality_counts"]
    status_counter = Counter(r["training_readiness"] for r in coverage_rows)
    qr_lines = [
        "# AgriMate Data Quality & Coverage Report",
        "",
        f"> **Generated:** {quality_report['generated_at_utc']}",
        f"> **Total Agricultural Images Scanned:** `{total}`",
        "",
        "## 1. Image Quality Summary",
        "",
        "| Metric | Observed Value |",
        "|---|---|",
        f"| Total Images Scanned | `{total}` |",
        f"| Acceptable | `{qc['Acceptable']}` |",
        f"| Needs review | `{qc['Needs review']}` |",
        f"| Unusable (Excluded) | `{qc['Unusable']}` |",
        f"| Exact Duplicate Pairs (SHA-256) | `{quality_report['exact_duplicate_pairs_count']}` |",
        f"| Near-Duplicate Pairs (dHash) | `{quality_report['near_duplicate_pairs_count']}` |",
        f"| Free Disk Space Available | `{source_audit['disk_check']['free_gb']} GB` (minimum for auto-download: `{source_audit['disk_check']['required_min_free_gb']} GB`) |",
        "",
        "## 2. Provenance & Verification Breakdown",
        "",
        f"- **By Source Type:** `{json.dumps(provenance_report['by_source_type'])}`",
        f"- **By Geographic Origin:** `{json.dumps(provenance_report['by_geographic_origin'])}`",
        f"- **By Verification Status:** `{json.dumps(provenance_report['by_verification_status'])}`",
        f"- **By Consent Status:** `{json.dumps(provenance_report['by_consent_status'])}`",
        "",
        "## 3. Coverage Readiness Across Registered Plant Conditions",
        "",
        "| Coverage Readiness Status | Number of Registered Conditions |",
        "|---|---|",
    ]
    for k, v in sorted(status_counter.items()):
        qr_lines.append(f"| `{k}` | `{v}` |")
    if total == 0:
        qr_lines.extend(
            [
                "",
                "> [!WARNING]",
                "> **0 agricultural images exist in this repository right now.** Neither `archive (5)/dataset_clean_final` nor downloaded public/field datasets are present on disk. All coverage rows are honestly marked `Data unavailable` until field or public images are ingested and expert-verified.",
            ]
        )
    qr_lines.extend(
        [
            "",
            "## 4. Machine-Readable Reports",
            "",
            "- [dataset_quality_report.json](AGRIMATE_DATA/reports/dataset_quality_report.json)",
            "- [provenance_report.json](AGRIMATE_DATA/reports/provenance_report.json)",
            "- [class_distribution.csv](AGRIMATE_DATA/reports/class_distribution.csv)",
            "- [duplicate_report.csv](AGRIMATE_DATA/reports/duplicate_report.csv)",
            "- [AGRIMATE_DATASET_COVERAGE.csv](AGRIMATE_DATASET_COVERAGE.csv)",
        ]
    )
    (repo_root / "AGRIMATE_DATA_QUALITY_REPORT.md").write_text("\n".join(qr_lines), encoding="utf-8")

    # 3. AGRIMATE_DATASET_SPLIT_REPORT.md
    sc = split_summary["split_counts"]
    lk = split_summary["leakage_check"]
    sr_lines = [
        "# AgriMate Dataset Split & Leakage Verification Report",
        "",
        f"> **Total Usable Images:** `{split_summary['usable_count']}` | **Excluded Unusable:** `{split_summary['excluded_unusable_count']}` | **Total Atomic Groups:** `{split_summary['total_groups']}`",
        "",
        "## 1. Split Distribution",
        "",
        "| Split | Image Count | Group Scope | Output CSV |",
        "|---|---|---|---|",
        f"| `train` | `{sc.get('train', 0)}` | Development pool (`~70%`) | `AGRIMATE_DATA/splits/train.csv` |",
        f"| `validation` | `{sc.get('validation', 0)}` | Development pool (`~15%`) | `AGRIMATE_DATA/splits/validation.csv` |",
        f"| `test` | `{sc.get('test', 0)}` | Held-out development pool (`~15%`) | `AGRIMATE_DATA/splits/test.csv` |",
        f"| `external_test` | `{sc.get('external_test', 0)}` | Independent Indian field / expert-verified pool | `AGRIMATE_DATA/splits/external_test.csv` |",
        "",
        "## 2. Leakage Prevention Guarantees",
        "",
        "- **Grouping Keys Enforced:** `duplicate_cluster_id`, exact `sha256`, `plant_id`, `farm_id`, `session_id`, and `(source_reference, state, district, collection_date)`.",
        "- **Near-Duplicate Isolation:** All images within Hamming distance `<= 6` on 64-bit `dHash` are merged into one atomic Union-Find group before splitting.",
        f"- **Post-Split Leakage Check Result:** `passed={lk.get('passed')}`, `violations={lk.get('violation_count', 0)}`.",
    ]
    (repo_root / "AGRIMATE_DATASET_SPLIT_REPORT.md").write_text("\n".join(sr_lines), encoding="utf-8")
