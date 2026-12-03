"""Validate and materialize AgriMate agricultural taxonomy & dataset registries."""
import json
from pathlib import Path
from typing import Any, Dict, List

import yaml

try:
    from .registry_data_crops import CROP_CATALOG
    from .registry_data_conditions import (
        AUTHORITATIVE_SOURCES,
        DISEASE_REGISTRY,
        NUTRIENT_AND_STRESS_REGISTRY,
        PEST_REGISTRY,
        PUBLIC_DATASETS_INVENTORY,
        REGIONAL_CALENDAR_REGISTRY,
    )
    from .schemas import (
        CropRegistryEntry,
        PlantHealthConditionEntry,
        PublicDatasetInventoryEntry,
    )
except ImportError:  # pragma: no cover - direct script execution
    from registry_data_crops import CROP_CATALOG
    from registry_data_conditions import (
        AUTHORITATIVE_SOURCES,
        DISEASE_REGISTRY,
        NUTRIENT_AND_STRESS_REGISTRY,
        PEST_REGISTRY,
        PUBLIC_DATASETS_INVENTORY,
        REGIONAL_CALENDAR_REGISTRY,
    )
    from schemas import (
        CropRegistryEntry,
        PlantHealthConditionEntry,
        PublicDatasetInventoryEntry,
    )


def load_config(config_path: Path) -> Dict[str, Any]:
    with open(config_path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def resolve_paths(config: Dict[str, Any], config_path: Path) -> Dict[str, Path]:
    base = config_path.parent
    resolved = {}
    for key, rel in config["paths"].items():
        resolved[key] = (base / rel).resolve()
    resolved["repo_root"] = base.parent.resolve()
    return resolved


def ensure_directory_tree(paths: Dict[str, Path]) -> None:
    dirs = [
        paths["raw_public"],
        paths["raw_indian_field"],
        paths["raw_expert_verified"],
        paths["processed_root"] / "crop_classification",
        paths["processed_root"] / "disease_classification",
        paths["processed_root"] / "detection",
        paths["processed_root"] / "segmentation",
        paths["processed_root"] / "severity",
        paths["processed_root"] / "unknown_conditions",
        paths["metadata_root"],
        paths["annotations_root"] / "classification",
        paths["annotations_root"] / "bounding_boxes",
        paths["annotations_root"] / "segmentation_masks",
        paths["annotations_root"] / "severity_labels",
        paths["splits_root"],
        paths["reports_root"],
        paths["versions_root"],
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)


def build_and_write_registries(paths: Dict[str, Path]) -> Dict[str, Any]:
    crops = [CropRegistryEntry(**c).model_dump() for c in CROP_CATALOG]
    diseases = [PlantHealthConditionEntry(**d).model_dump() for d in DISEASE_REGISTRY]
    pests = [PlantHealthConditionEntry(**p).model_dump() for p in PEST_REGISTRY]
    nutrients_stress = [PlantHealthConditionEntry(**n).model_dump() for n in NUTRIENT_AND_STRESS_REGISTRY]
    public_datasets = [PublicDatasetInventoryEntry(**ds).model_dump() for ds in PUBLIC_DATASETS_INVENTORY]

    repo_root = paths["repo_root"]
    meta_root = paths["metadata_root"]

    crop_doc = {
        "schema_version": "1.0.0",
        "total_crops": len(crops),
        "priority_tier_1_crops": [c["crop_name"] for c in crops if c["priority_tier"] == 1],
        "note": "Extensible Indian crop taxonomy across Groups A-G; presence in registry does NOT imply training data readiness.",
        "crops": crops,
    }
    disease_doc = {
        "schema_version": "1.0.0",
        "total_conditions": len(diseases),
        "categories_included": sorted({d["condition_category"] for d in diseases}),
        "conditions": diseases,
    }
    pest_doc = {
        "schema_version": "1.0.0",
        "total_pests": len(pests),
        "pests": pests,
    }
    nutrient_doc = {
        "schema_version": "1.0.0",
        "total_conditions": len(nutrients_stress),
        "conditions": nutrients_stress,
    }

    _write_json(meta_root / "crop_registry.json", crop_doc)
    _write_json(repo_root / "AGRIMATE_CROP_REGISTRY.json", crop_doc)

    _write_json(meta_root / "disease_registry.json", disease_doc)
    _write_json(repo_root / "AGRIMATE_DISEASE_REGISTRY.json", disease_doc)

    _write_json(meta_root / "pest_registry.json", pest_doc)
    _write_json(repo_root / "AGRIMATE_PEST_REGISTRY.json", pest_doc)

    _write_json(meta_root / "deficiency_registry.json", nutrient_doc)
    _write_json(repo_root / "AGRIMATE_NUTRIENT_STRESS_REGISTRY.json", nutrient_doc)

    _write_json(meta_root / "regional_calendar_registry.json", {"schema_version": "1.0.0", "calendars": REGIONAL_CALENDAR_REGISTRY})
    _write_json(meta_root / "authoritative_sources.json", {"schema_version": "1.0.0", "sources": AUTHORITATIVE_SOURCES})
    _write_json(meta_root / "public_datasets_inventory.json", {"schema_version": "1.0.0", "datasets": public_datasets})

    # Seed empty/explicit label_mapping.json if not yet customized
    label_map_path = paths["label_mapping_file"]
    if not label_map_path.exists():
        _write_json(
            label_map_path,
            {
                "_note": "Explicit folder/source label -> standardized registry condition_id mapping. Never assume raw folder names are valid.",
                "mappings": {},
            },
        )

    return {
        "crops": crops,
        "diseases": diseases,
        "pests": pests,
        "nutrients_stress": nutrients_stress,
        "public_datasets": public_datasets,
    }


if __name__ == "__main__":
    cfg_path = Path(__file__).resolve().parent / "config.yaml"
    cfg = load_config(cfg_path)
    p = resolve_paths(cfg, cfg_path)
    ensure_directory_tree(p)
    res = build_and_write_registries(p)
    print(f"Built registries: {len(res['crops'])} crops, {len(res['diseases'])} diseases, {len(res['pests'])} pests, {len(res['nutrients_stress'])} nutrient/stress entries")
