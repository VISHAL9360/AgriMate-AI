"""Download rich Indian agricultural datasets & Q&A corpora from Hugging Face Hub directly onto D:\\AGRIMATE_DATA."""
import argparse
import io
import json
import os
from pathlib import Path
import shutil
import sys
from typing import Any, Dict, List

try:
    from .registry_builder import load_config, resolve_paths
    from .source_registry import check_disk_space
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from dataset_pipeline.registry_builder import load_config, resolve_paths
    from dataset_pipeline.source_registry import check_disk_space


HF_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "hf_kisanvaani_qa",
        "repo_id": "KisanVaani/agriculture-qa-english-only",
        "tier": "goat_tabular",
        "target_subdir": "tabular_and_other/qa_multilingual_text/kisanvaani_qa",
        "approx_mb": 1.88,
        "extract_parquet_images": False,
    },
    {
        "id": "hf_kcc_transcripts",
        "repo_id": "Omegaindebt/Kisan_Call_Centre_Transcripts",
        "tier": "goat_tabular",
        "target_subdir": "tabular_and_other/qa_multilingual_text/kcc_transcripts_hf",
        "approx_mb": 465.82,
        "extract_parquet_images": False,
    },
    {
        "id": "hf_verified_agronomy_17k",
        "repo_id": "manifesta/verified-agronomy-17k",
        "tier": "goat_tabular",
        "target_subdir": "tabular_and_other/qa_multilingual_text/verified_agronomy_17k",
        "approx_mb": 24.07,
        "extract_parquet_images": False,
    },
    {
        "id": "hf_agronomy",
        "repo_id": "45acp/agronomy",
        "tier": "goat_tabular",
        "target_subdir": "tabular_and_other/qa_multilingual_text/agronomy_hf",
        "approx_mb": 2.15,
        "extract_parquet_images": False,
    },
    {
        "id": "hf_digigreen_indian_field",
        "repo_id": "DigiGreen/Crop_Disease_Images",
        "tier": "goat_vision",
        "target_subdir": "raw/indian_field/digigreen_india",
        "approx_mb": 174.62,
        "extract_parquet_images": True,
    },
    {
        "id": "hf_plantdoc",
        "repo_id": "agyaatcoder/PlantDoc",
        "tier": "goat_vision",
        "target_subdir": "raw/public/plantdoc_hf",
        "approx_mb": 945.88,
        "extract_parquet_images": True,
    },
]


def _safe_folder_name(val: str) -> str:
    cleaned = "".join(c if c.isalnum() or c in (" ", "-", "_", ".") else "_" for c in str(val)).strip()
    return cleaned or "unlabeled"


def _unpack_parquet_images(dest_dir: Path, label_candidates: List[str] | None = None) -> Dict[str, Any]:
    """Unpack embedded Parquet image blobs into class folders, sidecar .meta.json, and COCO boxes."""
    import pyarrow.parquet as pq
    from PIL import Image

    parquets = sorted(dest_dir.rglob("*.parquet"))
    if not parquets:
        return {"parquet_files": 0, "images_extracted": 0}

    label_cols = label_candidates or ["label", "disease", "category", "crop_disease", "class", "crop"]
    extracted_dir = dest_dir / "_unpacked_images"
    extracted_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    coco_images: List[Dict[str, Any]] = []
    coco_anns: List[Dict[str, Any]] = []
    coco_cats: Dict[str, int] = {}
    ann_id = 1
    img_id_counter = 1

    for pq_path in parquets:
        table = pq.read_table(pq_path)
        cols = table.column_names
        img_col = next((c for c in ("image", "img", "jpg", "png") if c in cols), None)
        if img_col is None:
            continue
        lbl_col = next((c for c in label_cols if c in cols), None)
        has_objects = "objects" in cols
        rows = table.to_pylist()
        for idx, row in enumerate(rows):
            img_obj = row.get(img_col)
            raw_bytes = img_obj.get("bytes") if isinstance(img_obj, dict) else (img_obj if isinstance(img_obj, bytes) else None)
            if not raw_bytes:
                continue

            objs = row.get("objects") if has_objects and isinstance(row.get("objects"), dict) else None
            obj_cats = objs.get("category", []) if objs else []
            obj_boxes = objs.get("bbox", []) if objs else []

            if lbl_col and row.get(lbl_col):
                lbl_val = str(row.get(lbl_col))
            elif obj_cats:
                lbl_val = str(obj_cats[0])
            else:
                lbl_val = "unknown"

            cls_dir = extracted_dir / _safe_folder_name(lbl_val)
            cls_dir.mkdir(parents=True, exist_ok=True)
            img_name = f"{pq_path.stem}_{idx:05d}.jpg"
            img_path = cls_dir / img_name
            with Image.open(io.BytesIO(raw_bytes)) as im:
                rgb = im.convert("RGB")
                w, h = rgb.size
                if not img_path.exists():
                    rgb.save(img_path, format="JPEG", quality=92)

            if obj_cats and obj_boxes:
                cur_img_id = img_id_counter
                img_id_counter += 1
                coco_images.append({"id": cur_img_id, "file_name": img_name, "width": w, "height": h})
                for cat_str, bx in zip(obj_cats, obj_boxes):
                    if not isinstance(bx, (list, tuple)) or len(bx) != 4:
                        continue
                    c_name = str(cat_str).strip()
                    if c_name not in coco_cats:
                        coco_cats[c_name] = len(coco_cats) + 1
                    coco_anns.append(
                        {
                            "id": ann_id,
                            "image_id": cur_img_id,
                            "category_id": coco_cats[c_name],
                            "bbox": [float(v) for v in bx],
                            "iscrowd": 0,
                        }
                    )
                    ann_id += 1

            meta = {k: v for k, v in row.items() if k != img_col and isinstance(v, (str, int, float, bool, list, dict))}
            if meta:
                with open(img_path.with_suffix(".meta.json"), "w", encoding="utf-8") as mf:
                    json.dump(meta, mf, ensure_ascii=False)
            count += 1

    if coco_anns:
        coco_doc = {
            "images": coco_images,
            "annotations": coco_anns,
            "categories": [{"id": cid, "name": cname} for cname, cid in coco_cats.items()],
        }
        with open(dest_dir / "coco_unpacked_annotations.json", "w", encoding="utf-8") as cf:
            json.dump(coco_doc, cf)

    return {
        "parquet_files": len(parquets),
        "images_extracted": count,
        "coco_boxes_exported": len(coco_anns),
    }


def download_hf_bundle(
    config_path: Path,
    tier: str = "all",
    min_free_gb: float = 5.0,
) -> Dict[str, Any]:
    """Download selected Hugging Face datasets directly to D:\\AGRIMATE_DATA using D:\\ cache only."""
    cfg = load_config(config_path)
    paths = resolve_paths(cfg, config_path)
    data_root = paths["data_root"]
    hf_cache = data_root / ".hf_cache"
    hf_cache.mkdir(parents=True, exist_ok=True)
    os.environ["HF_HOME"] = str(hf_cache)
    os.environ["HF_HUB_CACHE"] = str(hf_cache / "hub")

    from huggingface_hub import snapshot_download

    selected = HF_CATALOG if tier == "all" else [x for x in HF_CATALOG if x["tier"] == tier]
    results: List[Dict[str, Any]] = []
    for item in selected:
        disk = check_disk_space(data_root, min_free_gb=min_free_gb)
        if not disk["ok"]:
            results.append({"id": item["id"], "status": "stopped_low_disk_space", "disk": disk})
            break

        dest_dir = (data_root / item["target_subdir"]).resolve()
        dest_dir.mkdir(parents=True, exist_ok=True)
        print(f"[download_hf_bundle] Downloading {item['repo_id']} (~{item['approx_mb']} MB) -> {dest_dir} ...", file=sys.stderr, flush=True)
        snapshot_download(
            repo_id=item["repo_id"],
            repo_type="dataset",
            local_dir=str(dest_dir),
            cache_dir=str(hf_cache),
        )
        unpack_info = {}
        if item.get("extract_parquet_images"):
            unpack_info = _unpack_parquet_images(dest_dir)
        # Keep C: clean and reclaim D: cache overhead immediately
        if (hf_cache / "hub").exists():
            shutil.rmtree(hf_cache / "hub", ignore_errors=True)
        results.append(
            {
                "id": item["id"],
                "repo_id": item["repo_id"],
                "status": "downloaded",
                "target_dir": str(dest_dir),
                **unpack_info,
            }
        )

    return {
        "status": "completed",
        "disk": check_disk_space(data_root, min_free_gb=min_free_gb),
        "results": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Download GOAT HuggingFace agri datasets directly to D:\\AGRIMATE_DATA.")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config.d_drive.yaml")
    parser.add_argument("--tier", choices=["goat_tabular", "goat_vision", "all"], default="all")
    parser.add_argument("--min-free-gb", type=float, default=5.0)
    args = parser.parse_args()

    out = download_hf_bundle(args.config.resolve(), tier=args.tier, min_free_gb=args.min_free_gb)
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
