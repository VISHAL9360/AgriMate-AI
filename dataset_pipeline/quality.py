"""Image quality checks, EXIF normalization, SHA-256 exact hashing, and dHash deduplication."""
import hashlib
import io
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

import numpy as np
from PIL import ExifTags, Image, ImageOps

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None


DEFAULT_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def compute_sha256(file_path: Path) -> str:
    """Compute SHA-256 hex digest of a file."""
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_dhash_hex(pil_img: Image.Image, hash_size: int = 8) -> str:
    """Compute 64-bit difference hash (dHash) hex string using Pillow + NumPy."""
    gray = pil_img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.BILINEAR)
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = 0
    for val in diff.flatten():
        bits = (bits << 1) | int(bool(val))
    hex_len = (hash_size * hash_size) // 4
    return f"{bits:0{hex_len}x}"


def hamming_distance_hex(h1: Optional[str], h2: Optional[str]) -> int:
    """Compute bit-level Hamming distance between two hex dHashes."""
    if not h1 or not h2:
        return 64
    return (int(h1, 16) ^ int(h2, 16)).bit_count()


def _band_specs_for_threshold(hamming_threshold: int) -> List[Tuple[int, int]]:
    """Return bit (shift, mask) slices for exact pigeonhole Hamming search."""
    n_bands = hamming_threshold + 1
    width = 64 // n_bands
    band_specs: List[Tuple[int, int]] = []
    for b in range(n_bands):
        start = b * width
        bits_here = (64 - start) if b == n_bands - 1 else width
        band_specs.append((start, (1 << bits_here) - 1))
    return band_specs


def _iter_distinct_val_band_matches(
    rep_vals: List[Tuple[int, int]],
    hamming_threshold: int,
    skip_pair_fn: Optional[Callable[[int, int], bool]] = None,
    track_seen: bool = True,
) -> Iterable[Tuple[int, int, int]]:
    """Yield (idx_a, idx_b, dist) for representative integer dHashes within Hamming threshold."""
    if len(rep_vals) < 2 or hamming_threshold < 0:
        return
    if hamming_threshold >= 16:
        for pos_a, (idx_a, val_a) in enumerate(rep_vals):
            for idx_b, val_b in rep_vals[pos_a + 1 :]:
                if skip_pair_fn and skip_pair_fn(idx_a, idx_b):
                    continue
                dist = (val_a ^ val_b).bit_count()
                if dist <= hamming_threshold:
                    yield (idx_a, idx_b, dist)
        return

    band_specs = _band_specs_for_threshold(hamming_threshold)
    buckets: List[Dict[int, List[int]]] = [{} for _ in band_specs]
    for pos, (_idx, val) in enumerate(rep_vals):
        for b_idx, (shift, mask) in enumerate(band_specs):
            buckets[b_idx].setdefault((val >> shift) & mask, []).append(pos)

    seen_pairs: Optional[set[Tuple[int, int]]] = set() if track_seen else None
    for b_buckets in buckets:
        for group in b_buckets.values():
            if len(group) < 2:
                continue
            for p_a in range(len(group)):
                idx_a, val_a = rep_vals[group[p_a]]
                for p_b in range(p_a + 1, len(group)):
                    idx_b, val_b = rep_vals[group[p_b]]
                    if skip_pair_fn and skip_pair_fn(idx_a, idx_b):
                        continue
                    pair = (idx_a, idx_b) if idx_a < idx_b else (idx_b, idx_a)
                    if seen_pairs is not None and pair in seen_pairs:
                        continue
                    dist = (val_a ^ val_b).bit_count()
                    if dist <= hamming_threshold:
                        if seen_pairs is not None:
                            seen_pairs.add(pair)
                        yield (pair[0], pair[1], dist)


def find_near_duplicate_dhash_pairs(
    indexed_hashes: List[Tuple[int, str]],
    hamming_threshold: int = 6,
) -> List[Tuple[int, int, int]]:
    """Exact pigeonhole multi-index search for all pairs with Hamming distance <= threshold."""
    if len(indexed_hashes) < 2 or hamming_threshold < 0:
        return []
    parsed = [(idx, int(h, 16)) for idx, h in indexed_hashes]
    return list(_iter_distinct_val_band_matches(parsed, hamming_threshold=hamming_threshold, track_seen=True))


def find_cross_group_dhash_matches(
    indexed_hashes: List[Tuple[int, str]],
    group_by_idx: Dict[int, str],
    hamming_threshold: int = 6,
) -> List[Tuple[int, int, int]]:
    """Find cross-group near-duplicate dHash pairs in O(unique dHashes) memory without O(N^2) blowup."""
    if len(indexed_hashes) < 2 or hamming_threshold < 0:
        return []
    val_group_reps: Dict[int, Dict[str, int]] = {}
    for idx, h in indexed_hashes:
        val = int(h, 16)
        grp = group_by_idx[idx]
        grp_map = val_group_reps.setdefault(val, {})
        if grp not in grp_map:
            grp_map[grp] = idx

    cross_matches: List[Tuple[int, int, int]] = []
    rep_vals: List[Tuple[int, int]] = []
    for val, grp_map in val_group_reps.items():
        grp_items = list(grp_map.values())
        if len(grp_items) > 1:
            base_idx = grp_items[0]
            for other_idx in grp_items[1:]:
                pair = (base_idx, other_idx) if base_idx < other_idx else (other_idx, base_idx)
                cross_matches.append((pair[0], pair[1], 0))
        for rep_idx in grp_items:
            rep_vals.append((rep_idx, val))

    cross_matches.extend(
        _iter_distinct_val_band_matches(
            rep_vals,
            hamming_threshold=hamming_threshold,
            skip_pair_fn=lambda a, b: group_by_idx[a] == group_by_idx[b],
            track_seen=True,
        )
    )
    return cross_matches


def _laplacian_variance(gray_arr: np.ndarray) -> float:
    """Compute variance of Laplacian using OpenCV or pure NumPy fallback."""
    if cv2 is not None:
        return float(cv2.Laplacian(gray_arr, cv2.CV_64F).var())
    g = gray_arr.astype(np.float64)
    if g.shape[0] < 3 or g.shape[1] < 3:
        return 0.0
    lap = (
        g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4.0 * g[1:-1, 1:-1]
    )
    return float(np.var(lap))


def _extract_safe_camera_device(pil_img: Image.Image) -> Optional[str]:
    """Read non-PII camera Make/Model from EXIF without touching GPS tags."""
    try:
        exif = pil_img.getexif()
        if not exif:
            return None
        tag_map = {ExifTags.TAGS.get(k, str(k)): v for k, v in exif.items()}
        make = str(tag_map.get("Make", "")).strip()
        model = str(tag_map.get("Model", "")).strip()
        combined = " ".join(part for part in (make, model) if part).strip()
        return combined or None
    except Exception:
        return None


def assess_image_quality(
    file_path: Path,
    quality_cfg: Dict[str, Any],
) -> Dict[str, Any]:
    """Validate readability, EXIF orientation, dimensions, blur, exposure, and hashes."""
    supported = {e.lower() for e in quality_cfg.get("supported_extensions", DEFAULT_EXTS)}
    if file_path.suffix.lower() not in supported:
        return {
            "readable": False,
            "image_quality": "Unusable",
            "quality_issues": [f"unsupported_extension:{file_path.suffix.lower()}"],
            "width": None,
            "height": None,
            "blur_score": None,
            "brightness": None,
            "contrast_std": None,
            "sha256": compute_sha256(file_path) if file_path.exists() else None,
            "dhash": None,
            "camera_device": None,
        }

    sha256: Optional[str] = None
    try:
        raw_bytes = file_path.read_bytes()
        sha256 = hashlib.sha256(raw_bytes).hexdigest()
        with Image.open(io.BytesIO(raw_bytes)) as raw:
            camera_device = _extract_safe_camera_device(raw)
            img = ImageOps.exif_transpose(raw).convert("RGB")
            width, height = img.size
            gray_img = img.convert("L")
            gray_arr = np.asarray(gray_img, dtype=np.uint8)
            dhash = compute_dhash_hex(img)
    except Exception as exc:
        return {
            "readable": False,
            "image_quality": "Unusable",
            "quality_issues": [f"corrupt_or_unreadable:{type(exc).__name__}"],
            "width": None,
            "height": None,
            "blur_score": None,
            "brightness": None,
            "contrast_std": None,
            "sha256": sha256,
            "dhash": None,
            "camera_device": None,
        }

    blur_score = round(_laplacian_variance(gray_arr), 2)
    brightness = round(float(np.mean(gray_arr)), 2)
    contrast_std = round(float(np.std(gray_arr)), 2)
    min_side = min(width, height)
    aspect_ratio = round(max(width, height) / max(1, min_side), 2)

    hard_min_res = int(quality_cfg.get("hard_min_resolution_px", 64))
    min_res = int(quality_cfg.get("min_resolution_px", 128))
    max_aspect = float(quality_cfg.get("max_aspect_ratio", 4.0))
    min_blur = float(quality_cfg.get("min_blur_variance", 25.0))
    review_blur = float(quality_cfg.get("review_blur_variance", 60.0))
    min_bright = float(quality_cfg.get("min_brightness", 35.0))
    max_bright = float(quality_cfg.get("max_brightness", 235.0))
    min_contrast = float(quality_cfg.get("min_contrast_std", 8.0))

    unusable_issues: List[str] = []
    review_issues: List[str] = []

    if min_side < hard_min_res:
        unusable_issues.append(f"resolution_below_hard_min:{width}x{height}")
    elif min_side < min_res:
        review_issues.append(f"low_resolution:{width}x{height}")

    if aspect_ratio > max_aspect:
        unusable_issues.append(f"extreme_aspect_ratio:{aspect_ratio}")

    if blur_score < min_blur:
        unusable_issues.append(f"severe_blur:laplacian={blur_score}")
    elif blur_score < review_blur:
        review_issues.append(f"mild_blur:laplacian={blur_score}")

    if contrast_std < min_contrast:
        unusable_issues.append(f"blank_or_low_contrast:std={contrast_std}")

    if brightness < min_bright:
        review_issues.append(f"underexposed:mean={brightness}")
    elif brightness > max_bright:
        review_issues.append(f"overexposed:mean={brightness}")

    if unusable_issues:
        status = "Unusable"
    elif review_issues:
        status = "Needs review"
    else:
        status = "Acceptable"

    return {
        "readable": True,
        "image_quality": status,
        "quality_issues": unusable_issues + review_issues,
        "width": width,
        "height": height,
        "blur_score": blur_score,
        "brightness": brightness,
        "contrast_std": contrast_std,
        "sha256": sha256,
        "dhash": dhash,
        "camera_device": camera_device,
    }


def cluster_duplicates(
    records: List[Dict[str, Any]],
    hamming_threshold: int = 6,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Group exact SHA-256 duplicates and perceptual dHash near-duplicates using Union-Find."""
    n = len(records)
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

    # Exact SHA-256 matches
    sha_first_idx: Dict[str, int] = {}
    for i, rec in enumerate(records):
        sha = rec.get("sha256")
        if not sha:
            continue
        if sha in sha_first_idx:
            union(sha_first_idx[sha], i)
        else:
            sha_first_idx[sha] = i

    # Perceptual dHash near-duplicate matches (collapse identical hashes first to prevent O(N^2) blowup)
    val_groups: Dict[int, List[int]] = {}
    for i, rec in enumerate(records):
        h = rec.get("dhash")
        if h and (rec.get("contrast_std") is None or rec.get("contrast_std", 0.0) >= 8.0):
            val_groups.setdefault(int(h, 16), []).append(i)

    unique_reps: List[Tuple[int, int]] = []
    for val, grp in val_groups.items():
        base_idx = grp[0]
        for other_idx in grp[1:]:
            union(base_idx, other_idx)
        unique_reps.append((base_idx, val))

    for i, j, _dist in _iter_distinct_val_band_matches(
        unique_reps,
        hamming_threshold=hamming_threshold,
        skip_pair_fn=lambda a, b: find(a) == find(b),
        track_seen=False,
    ):
        union(i, j)

    clusters: Dict[int, List[int]] = {}
    for i in range(n):
        root = find(i)
        clusters.setdefault(root, []).append(i)

    duplicate_rows: List[Dict[str, Any]] = []
    cluster_counter = 0
    for root, members in clusters.items():
        if len(members) <= 1:
            idx = members[0]
            records[idx]["duplicate_cluster_id"] = None
            continue
        cluster_counter += 1
        cluster_id = f"dup_cluster_{cluster_counter:04d}"
        canonical_rec = records[members[0]]
        for idx in members:
            rec = records[idx]
            rec["duplicate_cluster_id"] = cluster_id
            if idx != members[0]:
                is_exact = rec.get("sha256") and rec.get("sha256") == canonical_rec.get("sha256")
                duplicate_rows.append(
                    {
                        "cluster_id": cluster_id,
                        "duplicate_type": "exact_sha256" if is_exact else "near_dhash",
                        "canonical_image_id": canonical_rec["image_id"],
                        "canonical_path": canonical_rec["file_path"],
                        "duplicate_image_id": rec["image_id"],
                        "duplicate_path": rec["file_path"],
                        "hamming_distance": hamming_distance_hex(canonical_rec.get("dhash"), rec.get("dhash")),
                    }
                )
    return records, duplicate_rows
