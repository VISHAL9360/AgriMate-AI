"""Leakage-free grouped dataset splitting with near-duplicate and field-session isolation."""
import csv
from pathlib import Path
import random
from typing import Any, Dict, List, Optional, Set, Tuple

try:
    from .quality import find_cross_group_dhash_matches, hamming_distance_hex
except ImportError:  # pragma: no cover
    from quality import find_cross_group_dhash_matches, hamming_distance_hex


SPLIT_COLUMNS = [
    "image_id",
    "file_path",
    "split",
    "split_group_id",
    "crop",
    "condition",
    "condition_type",
    "verification_status",
    "image_quality",
    "source_type",
    "source_reference",
    "geographic_origin",
    "state",
    "district",
    "season",
    "plant_id",
    "farm_id",
    "session_id",
    "sha256",
    "dhash",
    "duplicate_cluster_id",
]


def _build_split_groups(records: List[Dict[str, Any]]) -> List[List[Dict[str, Any]]]:
    """Merge records into leakage-free groups by duplicates, plant_id, farm_id, session_id, and field visit."""
    n = len(records)
    if n == 0:
        return []
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    key_owner: Dict[Tuple[str, str], int] = {}
    for i, rec in enumerate(records):
        keys: List[Tuple[str, str]] = []
        for field in ("duplicate_cluster_id", "sha256", "plant_id", "farm_id", "session_id"):
            val = rec.get(field)
            if val:
                keys.append((field, str(val)))
        if rec.get("collection_date") and rec.get("state"):
            visit_key = f"{rec.get('source_reference') or ''}|{rec['state']}|{rec.get('district') or ''}|{rec['collection_date']}"
            keys.append(("field_visit", visit_key))

        for k in keys:
            if k in key_owner:
                union(key_owner[k], i)
            else:
                key_owner[k] = i

    grouped: Dict[int, List[Dict[str, Any]]] = {}
    for i, rec in enumerate(records):
        grouped.setdefault(find(i), []).append(rec)

    ordered_groups = sorted(
        grouped.values(),
        key=lambda g: sorted(r["image_id"] for r in g)[0],
    )
    for idx, grp in enumerate(ordered_groups, start=1):
        gid = f"grp_{idx:05d}"
        for rec in grp:
            rec["split_group_id"] = gid
    return ordered_groups


def verify_no_leakage(
    split_records: List[Dict[str, Any]],
    hamming_threshold: int = 6,
) -> Dict[str, Any]:
    """Verify zero exact, near-duplicate, plant, farm, or session overlap across splits."""
    violations: List[str] = []
    seen_fields: Dict[str, Dict[str, str]] = {
        "sha256": {},
        "duplicate_cluster_id": {},
        "plant_id": {},
        "farm_id": {},
        "session_id": {},
    }

    for rec in split_records:
        sp = rec["split"]
        for field, seen_map in seen_fields.items():
            val = rec.get(field)
            if not val:
                continue
            prev_sp = seen_map.get(str(val))
            if prev_sp is None:
                seen_map[str(val)] = sp
            elif prev_sp != sp:
                violations.append(f"{field}={val} leaked between '{prev_sp}' and '{sp}'")

    # Check perceptual dHash cross-split similarity without quadratic same-split pair blowup
    indexed_dhash = [
        (idx, r["dhash"])
        for idx, r in enumerate(split_records)
        if r.get("dhash") and (r.get("contrast_std") is None or r.get("contrast_std", 0.0) >= 8.0)
    ]
    group_by_idx = {idx: r["split"] for idx, r in enumerate(split_records)}
    for i, j, dist in find_cross_group_dhash_matches(
        indexed_dhash,
        group_by_idx=group_by_idx,
        hamming_threshold=hamming_threshold,
    ):
        ri, rj = split_records[i], split_records[j]
        if ri["split"] != rj["split"]:
            violations.append(
                f"near_dhash(dist={dist}) between {ri['image_id']} ({ri['split']}) and {rj['image_id']} ({rj['split']})"
            )

    return {
        "passed": len(violations) == 0,
        "violation_count": len(violations),
        "violations": violations[:50],
    }


def _assign_dev_splits(
    dev_groups: List[List[Dict[str, Any]]],
    train_ratio: float,
    val_ratio: float,
    test_ratio: float,
    seed: int,
) -> Dict[str, List[Dict[str, Any]]]:
    """Deterministically assign development groups to train, validation, and test while balancing size & labels."""
    assignments: Dict[str, List[Dict[str, Any]]] = {"train": [], "validation": [], "test": []}
    if not dev_groups:
        return assignments

    rng = random.Random(seed)
    shuffled = list(dev_groups)
    rng.shuffle(shuffled)
    # Sort larger groups first within shuffled order for balanced quota packing
    shuffled.sort(key=lambda g: len(g), reverse=True)

    total_imgs = sum(len(g) for g in shuffled)
    total_ratio = max(1e-9, train_ratio + val_ratio + test_ratio)
    targets = {
        "train": total_imgs * (train_ratio / total_ratio),
        "validation": total_imgs * (val_ratio / total_ratio),
        "test": total_imgs * (test_ratio / total_ratio),
    }
    counts = {"train": 0, "validation": 0, "test": 0}
    label_counts: Dict[str, Dict[str, int]] = {"train": {}, "validation": {}, "test": {}}

    for grp in shuffled:
        # Pick split with largest relative deficit (target - current) / max(1, target), tie-broken by rarer label
        def score_split(sp: str) -> Tuple[float, float, int]:
            t = max(1e-6, targets[sp])
            deficit = (targets[sp] - counts[sp]) / t
            primary_label = (grp[0].get("condition") or "unknown")
            lbl_seen = label_counts[sp].get(primary_label, 0)
            return (deficit, targets[sp], -lbl_seen)

        chosen = max(("train", "validation", "test"), key=score_split)
        for rec in grp:
            copy_rec = dict(rec)
            copy_rec["split"] = chosen
            assignments[chosen].append(copy_rec)
            lbl = copy_rec.get("condition") or "unknown"
            label_counts[chosen][lbl] = label_counts[chosen].get(lbl, 0) + 1
        counts[chosen] += len(grp)

    return assignments


def split_dataset(
    records: List[Dict[str, Any]],
    splits_dir: Path,
    splitting_cfg: Dict[str, Any],
    near_dup_threshold: int = 6,
) -> Dict[str, Any]:
    """Filter unusable images, group to stop leakage, build splits, verify zero leakage, and write CSVs."""
    usable: List[Dict[str, Any]] = []
    excluded_unusable: List[Dict[str, Any]] = []
    for rec in records:
        if rec.get("image_quality") == "Unusable":
            excluded_unusable.append(rec)
        else:
            usable.append(dict(rec))

    groups = _build_split_groups(usable)

    configured_ext = {str(s).lower() for s in splitting_cfg.get("external_source_types", ["indian_field", "expert_verified", "field_collection"])}
    # Normalize aliases cleanly
    if "indian_field" in configured_ext:
        configured_ext.add("field_collection")

    ext_groups: List[List[Dict[str, Any]]] = []
    dev_groups: List[List[Dict[str, Any]]] = []
    for grp in groups:
        is_external = any((r.get("source_type") or "").lower() in configured_ext for r in grp)
        if is_external:
            ext_groups.append(grp)
        else:
            dev_groups.append(grp)

    assigned = _assign_dev_splits(
        dev_groups=dev_groups,
        train_ratio=float(splitting_cfg.get("train_ratio", 0.70)),
        val_ratio=float(splitting_cfg.get("validation_ratio", 0.15)),
        test_ratio=float(splitting_cfg.get("test_ratio", 0.15)),
        seed=int(splitting_cfg.get("random_seed", 42)),
    )
    external_rows: List[Dict[str, Any]] = []
    for grp in ext_groups:
        for rec in grp:
            copy_rec = dict(rec)
            copy_rec["split"] = "external_test"
            external_rows.append(copy_rec)
    assigned["external_test"] = external_rows

    all_split_records = (
        assigned["train"] + assigned["validation"] + assigned["test"] + assigned["external_test"]
    )
    leakage = verify_no_leakage(all_split_records, hamming_threshold=near_dup_threshold)
    if not leakage["passed"]:
        raise RuntimeError(f"Cross-split leakage check failed: {leakage['violations']}")

    splits_dir.mkdir(parents=True, exist_ok=True)
    csv_paths: Dict[str, str] = {}
    for split_name in ("train", "validation", "test", "external_test"):
        out_csv = splits_dir / f"{split_name}.csv"
        rows = assigned[split_name]
        with open(out_csv, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=SPLIT_COLUMNS, extrasaction="ignore")
            writer.writeheader()
            for r in rows:
                writer.writerow(r)
        csv_paths[split_name] = str(out_csv)

    return {
        "total_scanned": len(records),
        "excluded_unusable_count": len(excluded_unusable),
        "usable_count": len(usable),
        "total_groups": len(groups),
        "split_counts": {k: len(v) for k, v in assigned.items()},
        "group_counts": {
            "development_groups": len(dev_groups),
            "external_test_groups": len(ext_groups),
        },
        "csv_paths": csv_paths,
        "leakage_check": leakage,
    }
