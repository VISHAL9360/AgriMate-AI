"""Comprehensive pytest suite for AgriMate dataset engineering pipeline."""
import csv
import json
from pathlib import Path
import zipfile

import numpy as np
from PIL import Image, ImageDraw
import pytest
import yaml

from dataset_pipeline.annotation import (
    append_expert_annotation,
    import_cvat_xml,
    resolve_image_annotations,
    save_annotations_jsonl,
)
from dataset_pipeline.metadata_mapper import scan_and_map_images
from dataset_pipeline.quality import assess_image_quality, cluster_duplicates, hamming_distance_hex
from dataset_pipeline.registry_builder import (
    build_and_write_registries,
    ensure_directory_tree,
    load_config,
    resolve_paths,
)
from dataset_pipeline.run_pipeline import run_pipeline
from dataset_pipeline.source_registry import (
    check_disk_space,
    safe_extract_archive,
    validate_source_license,
)
from dataset_pipeline.splitter import split_dataset, verify_no_leakage


def _make_textured_leaf_image(path: Path, seed: int = 1, size: int = 256, tint=(40, 140, 55), exif_orient: int = None) -> None:
    """Create a deterministic non-uniform sharp synthetic test image ONLY inside pytest tmp_path."""
    rng = np.random.default_rng(seed)
    arr = rng.integers(0, 60, size=(size, size, 3), dtype=np.uint8)
    arr[..., 0] = np.clip(arr[..., 0] + tint[0], 0, 255)
    arr[..., 1] = np.clip(arr[..., 1] + tint[1], 0, 255)
    arr[..., 2] = np.clip(arr[..., 2] + tint[2], 0, 255)
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    for k in range(8, size, 24):
        draw.line([(k, 0), (size - k, size)], fill=(200, 120, 40), width=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    if exif_orient is not None:
        exif = img.getexif()
        exif[0x0112] = exif_orient
        img.save(path, format="JPEG", quality=92, exif=exif)
    else:
        img.save(path, format="JPEG", quality=92)


def _create_isolated_config(tmp_path: Path) -> Path:
    """Point pipeline config paths to an isolated temp workspace under tmp_path."""
    src_cfg = load_config(Path(__file__).resolve().parents[1] / "config.yaml")
    pipe_dir = tmp_path / "dataset_pipeline"
    pipe_dir.mkdir(parents=True, exist_ok=True)
    src_cfg["paths"] = {
        "data_root": "../AGRIMATE_DATA",
        "raw_public": "../AGRIMATE_DATA/raw/public",
        "raw_indian_field": "../AGRIMATE_DATA/raw/indian_field",
        "raw_expert_verified": "../AGRIMATE_DATA/raw/expert_verified",
        "processed_root": "../AGRIMATE_DATA/processed",
        "metadata_root": "../AGRIMATE_DATA/metadata",
        "annotations_root": "../AGRIMATE_DATA/annotations",
        "splits_root": "../AGRIMATE_DATA/splits",
        "reports_root": "../AGRIMATE_DATA/reports",
        "versions_root": "../AGRIMATE_DATA/versions",
        "label_mapping_file": "../AGRIMATE_DATA/metadata/label_mapping.json",
        "legacy_train_dataset": "../missing_legacy_dir",
    }
    cfg_path = pipe_dir / "config.yaml"
    cfg_path.write_text(yaml.safe_dump(src_cfg), encoding="utf-8")
    return cfg_path


def test_registries_build_and_cover_diverse_indian_groups(tmp_path: Path):
    cfg_path = _create_isolated_config(tmp_path)
    cfg = load_config(cfg_path)
    paths = resolve_paths(cfg, cfg_path)
    ensure_directory_tree(paths)
    res = build_and_write_registries(paths)

    assert len(res["crops"]) >= 80
    categories = {c["category"] for c in res["crops"]}
    assert {
        "cereals_and_millets",
        "pulses_and_legumes",
        "oilseed_crops",
        "commercial_and_fibre_crops",
        "vegetables",
        "plantation_and_spice_crops",
        "fruits_and_horticultural_crops",
    }.issubset(categories)
    assert len(res["diseases"]) >= 65
    assert len(res["pests"]) >= 7
    assert any(n["condition_category"] == "unknown" for n in res["nutrients_stress"])
    assert (tmp_path / "AGRIMATE_CROP_REGISTRY.json").exists()


def test_disk_check_license_and_zip_slip_guard(tmp_path: Path):
    blocked = check_disk_space(tmp_path, min_free_gb=999999.0)
    assert blocked["ok"] is False
    assert "below required minimum" in blocked["reason"]

    ok_lic = validate_source_license("CC BY 4.0")
    rev_lic = validate_source_license("Unknown / Research competition terms")
    assert ok_lic["commercial_safe"] is True
    assert rev_lic["commercial_safe"] is False

    # Good zip extraction
    good_zip = tmp_path / "good.zip"
    with zipfile.ZipFile(good_zip, "w") as zf:
        zf.writestr("folder/info.txt", "hello")
    extracted = safe_extract_archive(good_zip, tmp_path / "out_good")
    assert len(extracted) == 1

    # Zip-slip traversal blocked
    evil_zip = tmp_path / "evil.zip"
    with zipfile.ZipFile(evil_zip, "w") as zf:
        zf.writestr("../../outside.txt", "evil")
    with pytest.raises(ValueError, match="Unsafe zip member path blocked"):
        safe_extract_archive(evil_zip, tmp_path / "out_evil")


def test_quality_checks_and_near_duplicate_clustering(tmp_path: Path):
    q_cfg = load_config(Path(__file__).resolve().parents[1] / "config.yaml")["quality"]

    sharp_path = tmp_path / "sharp.jpg"
    _make_textured_leaf_image(sharp_path, seed=10, size=256)
    res_sharp = assess_image_quality(sharp_path, q_cfg)
    assert res_sharp["image_quality"] == "Acceptable"
    assert res_sharp["width"] == 256

    # EXIF orientation 6 rotates 200x100 into 100x200
    rot_path = tmp_path / "rot.jpg"
    img = Image.new("RGB", (200, 140), (60, 120, 60))
    draw = ImageDraw.Draw(img)
    for x in range(0, 200, 12):
        draw.line([(x, 0), (x, 140)], fill=(200, 200, 80), width=2)
    exif = img.getexif()
    exif[0x0112] = 6
    img.save(rot_path, format="JPEG", exif=exif)
    res_rot = assess_image_quality(rot_path, q_cfg)
    assert res_rot["width"] == 140 and res_rot["height"] == 200

    # Corrupt file
    bad_path = tmp_path / "corrupt.jpg"
    bad_path.write_bytes(b"not-a-valid-jpeg")
    res_bad = assess_image_quality(bad_path, q_cfg)
    assert res_bad["image_quality"] == "Unusable"
    assert any("corrupt_or_unreadable" in s for s in res_bad["quality_issues"])

    # Flat blank low-contrast blurred image -> Unusable
    flat_path = tmp_path / "flat.png"
    Image.new("RGB", (200, 200), (120, 120, 120)).save(flat_path)
    res_flat = assess_image_quality(flat_path, q_cfg)
    assert res_flat["image_quality"] == "Unusable"

    # Near duplicate with slight brightness adjustment should cluster via dHash
    near_path = tmp_path / "sharp_recompressed.jpg"
    with Image.open(sharp_path) as im:
        arr = np.clip(np.asarray(im, dtype=np.int16) + 8, 0, 255).astype(np.uint8)
        Image.fromarray(arr).save(near_path, format="JPEG", quality=60)
    res_near = assess_image_quality(near_path, q_cfg)
    assert hamming_distance_hex(res_sharp["dhash"], res_near["dhash"]) <= 6

    recs = [
        {"image_id": "a", "file_path": "sharp.jpg", **res_sharp},
        {"image_id": "b", "file_path": "sharp_copy.jpg", **res_sharp},
        {"image_id": "c", "file_path": "sharp_recompressed.jpg", **res_near},
    ]
    clustered, dup_rows = cluster_duplicates(recs, hamming_threshold=6)
    assert len({r["duplicate_cluster_id"] for r in clustered}) == 1
    assert len(dup_rows) == 2


def test_explicit_label_mapping_annotations_and_cvat_import(tmp_path: Path):
    cfg_path = _create_isolated_config(tmp_path)
    cfg = load_config(cfg_path)
    paths = resolve_paths(cfg, cfg_path)
    ensure_directory_tree(paths)
    reg = build_and_write_registries(paths)

    # Explicit label mapping ONLY translates configured folder keys
    mapping_doc = {
        "mappings": {
            "Tomato___Early_blight": {"condition_id": "tomato_early_blight"},
        }
    }
    paths["label_mapping_file"].write_text(json.dumps(mapping_doc), encoding="utf-8")

    img1 = paths["raw_public"] / "PlantDoc" / "Tomato___Early_blight" / "leaf1.jpg"
    img2 = paths["raw_public"] / "UnknownSrc" / "Secret_Folder_Name" / "leaf2.jpg"
    _make_textured_leaf_image(img1, seed=21)
    _make_textured_leaf_image(img2, seed=22)

    all_conds = reg["diseases"] + reg["pests"] + reg["nutrients_stress"]
    records, _ = scan_and_map_images(paths, cfg, reg["crops"], all_conds)
    assert len(records) == 2

    rec1 = next(r for r in records if r["file_path"].endswith("leaf1.jpg"))
    rec2 = next(r for r in records if r["file_path"].endswith("leaf2.jpg"))
    assert rec1["crop"] == "Tomato"
    assert rec1["condition"] == "Tomato Early Blight"
    assert rec1["verification_status"] == "unverified"
    assert rec1["variety"] is None  # missing stays null, never fabricated
    assert rec2["condition"] is None  # folder name NEVER blindly trusted
    assert rec2["condition_type"] == "unknown"

    # Pseudo-label rejected
    with pytest.raises(ValueError, match="Pseudo-label"):
        append_expert_annotation([], rec1["image_id"], "auto_model_v1", "Tomato Early Blight", "fungal_disease", 0.99)

    # Multi-annotator disagreement -> needs_adjudication -> adjudicator approval
    ann: list = []
    ann = append_expert_annotation(ann, rec1["image_id"], "dr_anita", "Tomato Early Blight", "fungal_disease", 0.9)
    ann = append_expert_annotation(ann, rec1["image_id"], "dr_ravi", "Tomato Septoria Leaf Spot", "fungal_disease", 0.8)
    res_conflict = resolve_image_annotations(ann)
    assert res_conflict[rec1["image_id"]]["verification_status"] == "needs_adjudication"
    assert res_conflict[rec1["image_id"]]["condition"] is None

    ann = append_expert_annotation(
        ann,
        rec1["image_id"],
        "kvk_senior_adjudicator",
        "Tomato Early Blight",
        "fungal_disease",
        0.95,
        evidence_reference="concentric_rings_confirmed",
        reviewer_status="approved",
    )
    ann_file = paths["annotations_root"] / "classification" / "expert_annotations.jsonl"
    save_annotations_jsonl(ann, ann_file)
    res_adj = resolve_image_annotations(ann)
    assert res_adj[rec1["image_id"]]["verification_status"] == "adjudicated"
    assert res_adj[rec1["image_id"]]["condition"] == "Tomato Early Blight"

    # CVAT XML 1.1 bounding-box parsing
    cvat_xml = paths["annotations_root"] / "bounding_boxes" / "sample.xml"
    cvat_xml.write_text(
        '<annotations><image id="0" name="leaf1.jpg" width="256" height="256">'
        '<box label="Early Blight" occluded="0" xtl="10.0" ytl="12.0" xbr="120.5" ybr="130.5"/></image></annotations>',
        encoding="utf-8",
    )
    parsed = import_cvat_xml(cvat_xml)
    assert len(parsed["images"]) == 1
    assert parsed["images"][0]["boxes"][0]["label"] == "Early Blight"


def test_grouped_split_prevents_duplicate_and_plant_leakage(tmp_path: Path):
    cfg_path = _create_isolated_config(tmp_path)
    cfg = load_config(cfg_path)
    paths = resolve_paths(cfg, cfg_path)
    ensure_directory_tree(paths)
    reg = build_and_write_registries(paths)

    # Create 8 distinct public texture images + 1 exact dup + 1 unusable + 2 Indian field images sharing plant_id
    for idx in range(1, 9):
        _make_textured_leaf_image(paths["raw_public"] / "ds1" / f"p{idx}.jpg", seed=100 + idx)
    # Exact duplicate of p1.jpg placed in another public subfolder
    (paths["raw_public"] / "ds2").mkdir(parents=True, exist_ok=True)
    (paths["raw_public"] / "ds2" / "p1_dup.jpg").write_bytes((paths["raw_public"] / "ds1" / "p1.jpg").read_bytes())
    # Corrupt image that must be excluded
    (paths["raw_public"] / "ds1" / "broken.jpg").write_bytes(b"corrupt")

    # Indian field samples sharing same plant_id -> must stay together in external_test.csv
    f1 = paths["raw_indian_field"] / "tn" / "rice_1.jpg"
    f2 = paths["raw_indian_field"] / "tn" / "rice_2.jpg"
    _make_textured_leaf_image(f1, seed=501)
    _make_textured_leaf_image(f2, seed=502)
    meta = {"crop": "Paddy", "state": "Tamil Nadu", "district": "Thanjavur", "plant_id": "tn_plant_99", "consent_status": "obtained"}
    f1.with_suffix(".meta.json").write_text(json.dumps(meta), encoding="utf-8")
    f2.with_suffix(".meta.json").write_text(json.dumps(meta), encoding="utf-8")

    all_conds = reg["diseases"] + reg["pests"] + reg["nutrients_stress"]
    records, _ = scan_and_map_images(paths, cfg, reg["crops"], all_conds)
    split_res = split_dataset(records, paths["splits_root"], cfg["splitting"], near_dup_threshold=6)

    assert split_res["excluded_unusable_count"] == 1
    assert split_res["split_counts"]["external_test"] == 2
    assert split_res["leakage_check"]["passed"] is True

    # Confirm duplicate pair p1.jpg and p1_dup.jpg landed in identical split
    assigned_by_path = {}
    for sp in ("train", "validation", "test", "external_test"):
        with open(paths["splits_root"] / f"{sp}.csv", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                assigned_by_path[row["file_path"]] = sp
    p1_key = [k for k in assigned_by_path if k.endswith("ds1/p1.jpg")][0]
    dup_key = [k for k in assigned_by_path if k.endswith("ds2/p1_dup.jpg")][0]
    assert assigned_by_path[p1_key] == assigned_by_path[dup_key]

    # Negative test: prove verify_no_leakage catches deliberate cross-split duplicate leakage
    leaked = [
        {"image_id": "x1", "split": "train", "sha256": "abc", "dhash": "ffff0000ffff0000", "duplicate_cluster_id": "c1"},
        {"image_id": "x2", "split": "test", "sha256": "abc", "dhash": "ffff0000ffff0000", "duplicate_cluster_id": "c1"},
    ]
    leak_report = verify_no_leakage(leaked)
    assert leak_report["passed"] is False
    assert leak_report["violation_count"] >= 1


def test_full_pipeline_empty_repo_is_strictly_honest(tmp_path: Path):
    cfg_path = _create_isolated_config(tmp_path)
    summary = run_pipeline(cfg_path, skip_download=True, dry_run=False)

    assert summary["images_scanned"] == 0
    assert summary["leakage_passed"] is True
    assert summary["split_counts"] == {"train": 0, "validation": 0, "test": 0, "external_test": 0}

    cov_path = tmp_path / "AGRIMATE_DATASET_COVERAGE.csv"
    assert cov_path.exists()
    with open(cov_path, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == summary["coverage_rows"]
    assert all(r["training_readiness"] == "Data unavailable" for r in rows)
    assert all(r["available_image_count"] == "0" for r in rows)
    assert (tmp_path / "AGRIMATE_DATASET_MANIFEST.json").exists()
    assert (tmp_path / "AGRIMATE_DATA_QUALITY_REPORT.md").exists()
    assert (tmp_path / "AGRIMATE_DATASET_SPLIT_REPORT.md").exists()
    assert (tmp_path / "AGRIMATE_PUBLIC_DATASETS_INVENTORY.md").exists()


def test_full_pipeline_with_verified_and_public_synthetic_images(tmp_path: Path):
    cfg_path = _create_isolated_config(tmp_path)
    cfg = load_config(cfg_path)
    paths = resolve_paths(cfg, cfg_path)
    ensure_directory_tree(paths)

    paths["label_mapping_file"].write_text(
        json.dumps({"mappings": {"paddy_blast": {"condition_id": "rice_blast"}}}),
        encoding="utf-8",
    )
    for i in range(1, 6):
        _make_textured_leaf_image(paths["raw_public"] / "paddy_blast" / f"pub_{i}.jpg", seed=700 + i)
    ext_img = paths["raw_expert_verified"] / "paddy_blast" / "tn_ext_1.jpg"
    _make_textured_leaf_image(ext_img, seed=801)
    ext_img.with_suffix(".meta.json").write_text(
        json.dumps({"state": "Tamil Nadu", "district": "Thanjavur", "season": "Kharif", "consent_status": "obtained"}),
        encoding="utf-8",
    )

    summary = run_pipeline(cfg_path, skip_download=True, dry_run=False)
    assert summary["images_scanned"] == 6
    assert summary["split_counts"]["external_test"] == 1
    assert summary["split_counts"]["train"] + summary["split_counts"]["validation"] + summary["split_counts"]["test"] == 5
    assert summary["leakage_passed"] is True

    with open(tmp_path / "AGRIMATE_DATASET_COVERAGE.csv", encoding="utf-8") as f:
        cov = {r["disease_or_condition"]: r for r in csv.DictReader(f)}
    blast = cov["Rice Blast"]
    assert int(blast["available_image_count"]) == 6
    assert int(blast["verified_image_count"]) == 1
    assert blast["training_readiness"] == "Requires more field data"
