"""Leakage-guarded dataset loader, biologically safe augmentations, and balanced DataLoaders."""
import csv
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageOps
import torch
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
import torchvision.transforms as T

try:
    import albumentations as A  # noqa: F401

    ALBUMENTATIONS_AVAILABLE = True
except ImportError:
    ALBUMENTATIONS_AVAILABLE = False


def load_split_records(
    splits_dir: Path,
    split_names: Sequence[str] = ("train", "validation", "test", "external_test"),
    repo_root: Optional[Path] = None,
) -> Dict[str, List[Dict[str, Any]]]:
    """Read Document 1 CSV splits cleanly and resolve image file paths."""
    root = repo_root or splits_dir.parent.parent
    out: Dict[str, List[Dict[str, Any]]] = {}
    for sp in split_names:
        csv_path = splits_dir / f"{sp}.csv"
        rows: List[Dict[str, Any]] = []
        if csv_path.exists():
            with open(csv_path, encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    fp = Path(r["file_path"])
                    if not fp.is_absolute():
                        fp = (root / fp).resolve()
                    r["resolved_path"] = str(fp)
                    rows.append(r)
        out[sp] = rows
    return out


def verify_split_isolation(split_records: Dict[str, List[Dict[str, Any]]]) -> Dict[str, Any]:
    """Verify Document 1 splits have zero shared duplicate_cluster_id, sha256, plant_id, or farm_id across folds."""
    seen: Dict[str, Dict[str, str]] = {
        "duplicate_cluster_id": {},
        "sha256": {},
        "plant_id": {},
        "farm_id": {},
        "session_id": {},
    }
    violations: List[str] = []
    for sp, rows in split_records.items():
        for row in rows:
            for field, table in seen.items():
                val = (row.get(field) or "").strip()
                if not val:
                    continue
                prev = table.get(val)
                if prev is None:
                    table[val] = sp
                elif prev != sp:
                    violations.append(f"Leakage on {field}={val}: {prev} vs {sp}")
    if violations:
        raise RuntimeError(f"Split leakage detected: {violations[:10]}")
    return {"passed": True, "violation_count": 0}


def build_transforms(
    prep_cfg: Optional[Dict[str, Any]] = None,
    is_train: bool = False,
) -> Tuple[T.Compose, Dict[str, Any]]:
    """Build reproducible preprocessing transforms. Training augmentations never leak to eval."""
    cfg = prep_cfg or {}
    img_size = int(cfg.get("image_size", 224))
    mean = list(cfg.get("mean", [0.485, 0.456, 0.406]))
    std = list(cfg.get("std", [0.229, 0.224, 0.225]))

    if is_train:
        rot = float(cfg.get("rotation_degrees", 25))
        bright = float(cfg.get("brightness_jitter", 0.25))
        contrast = float(cfg.get("contrast_jitter", 0.25))
        sat = float(cfg.get("saturation_jitter", 0.20))
        hue = float(cfg.get("hue_jitter", 0.04))
        ops = [
            T.RandomResizedCrop(img_size, scale=(0.75, 1.0), ratio=(0.85, 1.15)),
            T.RandomHorizontalFlip(p=0.5),
            T.RandomRotation(degrees=rot),
            T.ColorJitter(brightness=bright, contrast=contrast, saturation=sat, hue=hue),
            T.RandomApply([T.GaussianBlur(kernel_size=3, sigma=(0.1, 1.2))], p=0.15),
            T.ToTensor(),
            T.Normalize(mean=mean, std=std),
        ]
        meta = {
            "backend": "torchvision",
            "albumentations_available": ALBUMENTATIONS_AVAILABLE,
            "is_train": True,
            "image_size": img_size,
            "operations": [
                "RandomResizedCrop(0.75-1.0)",
                "RandomHorizontalFlip",
                f"RandomRotation({rot})",
                f"ColorJitter(b={bright},c={contrast},s={sat},h={hue})",
                "MildGaussianBlur(p=0.15)",
                "Normalize",
            ],
            "note": "No extreme hue inversion or symptom-erasing crops.",
        }
        return T.Compose(ops), meta

    ops = [
        T.Resize((img_size, img_size)),
        T.ToTensor(),
        T.Normalize(mean=mean, std=std),
    ]
    meta = {
        "backend": "torchvision",
        "albumentations_available": ALBUMENTATIONS_AVAILABLE,
        "is_train": False,
        "image_size": img_size,
        "operations": [f"Resize({img_size})", "Normalize"],
    }
    return T.Compose(ops), meta


def compute_class_imbalance_report(labels: Sequence[int], idx_to_class: Dict[int, str]) -> Dict[str, Any]:
    """Summarize class support and flag minority-class skew clearly."""
    counts: Dict[str, int] = {name: 0 for name in idx_to_class.values()}
    for y in labels:
        name = idx_to_class.get(int(y), str(y))
        counts[name] = counts.get(name, 0) + 1
    non_zero = [c for c in counts.values() if c > 0]
    ratio = round(max(non_zero) / max(1, min(non_zero)), 2) if non_zero else 0.0
    return {
        "class_counts": counts,
        "min_class_count": min(non_zero) if non_zero else 0,
        "max_class_count": max(non_zero) if non_zero else 0,
        "imbalance_ratio": ratio,
        "imbalanced": ratio > 3.0,
    }


class AgriMateImageDataset(Dataset):
    """PyTorch Dataset backed directly by Document 1 CSV split rows."""

    def __init__(
        self,
        records: List[Dict[str, Any]],
        class_to_idx: Dict[str, int],
        label_fn,
        transform: Optional[T.Compose] = None,
        multilabel: bool = False,
    ):
        self.records = list(records)
        self.class_to_idx = dict(class_to_idx)
        self.label_fn = label_fn
        self.transform = transform or build_transforms(is_train=False)[0]
        self.multilabel = multilabel
        self.targets = [self.label_fn(r, self.class_to_idx) for r in self.records]

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor, Dict[str, Any]]:
        rec = self.records[idx]
        img_path = Path(rec.get("resolved_path") or rec["file_path"])
        with Image.open(img_path) as raw:
            img = ImageOps.exif_transpose(raw).convert("RGB")
        tensor = self.transform(img)
        target = self.targets[idx]
        target_t = (
            torch.tensor(target, dtype=torch.float32)
            if self.multilabel
            else torch.tensor(int(target), dtype=torch.long)
        )
        return tensor, target_t, {
            "image_id": rec.get("image_id", ""),
            "file_path": str(img_path),
            "crop": rec.get("crop", ""),
            "condition": rec.get("condition", ""),
            "source_type": rec.get("source_type", ""),
            "geographic_origin": rec.get("geographic_origin", ""),
            "state": rec.get("state", ""),
            "verification_status": rec.get("verification_status", ""),
        }


def make_balanced_sampler(labels: Sequence[int]) -> WeightedRandomSampler:
    """Create inverse-frequency WeightedRandomSampler to mitigate rare-disease suppression."""
    counts: Dict[int, int] = {}
    for y in labels:
        counts[int(y)] = counts.get(int(y), 0) + 1
    weights = torch.tensor([1.0 / max(1, counts[int(y)]) for y in labels], dtype=torch.double)
    return WeightedRandomSampler(weights=weights, num_samples=len(weights), replacement=True)


def save_split_loader_metadata(out_path: Path, payload: Dict[str, Any]) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
