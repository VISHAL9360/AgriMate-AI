"""Pre-inference image validation, quality classification, and farmer photography guidance."""
import io
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None


QUALITY_STATUS_VALUES = (
    "Acceptable",
    "Needs better photograph",
    "Unsupported image",
    "Insufficient visual evidence",
)


def _has_valid_magic_header(file_bytes: bytes) -> bool:
    """Quick magic-byte header validation for JPEG, PNG, WebP, or BMP."""
    if len(file_bytes) < 12:
        return False
    if file_bytes.startswith(b"\xff\xd8\xff"):
        return True
    if file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return True
    if file_bytes[:4] == b"RIFF" and file_bytes[8:12] == b"WEBP":
        return True
    if file_bytes[:2] == b"BM":
        return True
    return False


def decode_validated_image(
    file_bytes: bytes,
    max_upload_mb: float = 10.0,
    allowed_formats: Optional[List[str]] = None,
    max_image_pixels: int = 25_000_000,
) -> Tuple[Optional[Image.Image], Dict[str, Any]]:
    """Verify byte length, magic bytes, format, decompression limits & EXIF-normalize RGB image."""
    if not file_bytes:
        return None, {
            "valid": False,
            "quality_status": "Unsupported image",
            "issues": ["Empty upload payload."],
            "instructions": ["Select a valid crop or leaf photograph before uploading."],
        }

    size_mb = len(file_bytes) / (1024 * 1024)
    if size_mb > max_upload_mb:
        return None, {
            "valid": False,
            "quality_status": "Unsupported image",
            "issues": [f"Image size ({size_mb:.2f} MB) exceeds {max_upload_mb:.1f} MB limit."],
            "instructions": ["Compress or capture the photograph using standard camera resolution (<10 MB)."],
        }

    if not _has_valid_magic_header(file_bytes):
        return None, {
            "valid": False,
            "quality_status": "Unsupported image",
            "issues": ["File content header is not a supported JPG, PNG, WebP, or BMP image."],
            "instructions": ["Upload an authentic JPG, PNG, or WebP photograph from your phone camera."],
        }

    allowed = {f.upper() for f in (allowed_formats or ["JPEG", "JPG", "PNG", "WEBP", "BMP"])}
    Image.MAX_IMAGE_PIXELS = max_image_pixels
    try:
        with Image.open(io.BytesIO(file_bytes)) as raw:
            fmt = (raw.format or "").upper()
            if fmt and fmt not in allowed:
                return None, {
                    "valid": False,
                    "quality_status": "Unsupported image",
                    "issues": [f"Unsupported image format '{fmt}'."],
                    "instructions": ["Upload a JPG, PNG, or WebP photograph captured by your phone camera."],
                }
            w, h = raw.size
            if w * h > max_image_pixels:
                return None, {
                    "valid": False,
                    "quality_status": "Unsupported image",
                    "issues": [f"Image pixel count ({w}x{h}) exceeds safety limit."],
                    "instructions": ["Upload a standard smartphone image (<25 megapixels)."],
                }
            img = ImageOps.exif_transpose(raw)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.split()[3])
                rgb = bg
            else:
                rgb = img.convert("RGB")
            rgb.load()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        return None, {
            "valid": False,
            "quality_status": "Unsupported image",
            "issues": [f"Corrupt or unsafe image bytes ({type(exc).__name__})."],
            "instructions": ["Re-capture or re-select a non-corrupted JPG/PNG photograph."],
        }

    return rgb, {"valid": True, "format": fmt or "UNKNOWN", "size_mb": round(size_mb, 3)}


def _laplacian_variance(gray: np.ndarray) -> float:
    if cv2 is not None:
        return float(cv2.Laplacian(np.clip(gray, 0, 255).astype(np.uint8), cv2.CV_64F).var())
    g = gray.astype(np.float64)
    if g.shape[0] < 3 or g.shape[1] < 3:
        return 0.0
    lap = g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4.0 * g[1:-1, 1:-1]
    return float(np.var(lap))


def assess_field_image_quality(
    rgb_img: Image.Image,
    cfg: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Evaluate image suitability without rejecting realistic field photos unnecessarily.

    Returns quality_status in:
      - Acceptable
      - Needs better photograph
      - Unsupported image
      - Insufficient visual evidence
    plus simple, actionable farmer instructions.
    """
    q = cfg or {}
    hard_min_res = int(q.get("hard_min_resolution_px", 64))
    min_res = int(q.get("min_resolution_px", 128))
    max_aspect = float(q.get("max_aspect_ratio", 4.0))
    min_blur = float(q.get("min_blur_variance", 22.0))
    min_bright = float(q.get("min_brightness", 32.0))
    max_bright = float(q.get("max_brightness", 238.0))
    min_contrast = float(q.get("min_contrast_std", 8.0))
    min_tissue = float(q.get("min_plant_tissue_ratio", 0.06))

    w, h = rgb_img.size
    min_side = min(w, h)
    aspect = max(w, h) / max(1, min_side)

    probe = rgb_img.resize((224, 224), Image.Resampling.BILINEAR)
    arr = np.asarray(probe, dtype=np.float32)
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    blur_var = round(_laplacian_variance(gray), 2)
    mean_luma = round(float(np.mean(gray)), 2)
    std_luma = round(float(np.std(gray)), 2)

    # Plant / foliar pigment heuristic: green vegetation OR chlorotic yellow / necrotic earthy leaf tissue.
    # Intentionally generous to soil-backed field photos so valid field images are not overly dropped,
    # while catching blue-sky-only, pure indoor studio objects, screenshots, or solid walls.
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    green_leaf = (g > b + 6.0) & (g >= r * 0.85) & (g > 32.0)
    yellow_necrotic_leaf = (r > b + 15.0) & (g > b + 4.0) & (r > 48.0) & (r < 245.0)
    plant_tissue_ratio = round(float(np.mean(green_leaf | yellow_necrotic_leaf)), 3)

    # Edge density helps spot artificial blank/flat non-natural screenshots
    dx = np.abs(np.diff(gray, axis=1))
    dy = np.abs(np.diff(gray, axis=0))
    edge_score = round(float(np.mean(dx > 12.0) + np.mean(dy > 12.0)) / 2.0, 3)

    issues: List[str] = []
    instructions: List[str] = []
    status = "Acceptable"
    suitable = True

    if min_side < hard_min_res or std_luma < 1.5 or aspect > max_aspect:
        suitable = False
        status = "Unsupported image"
        if min_side < hard_min_res:
            issues.append(f"Image resolution too tiny ({w}x{h}px; need at least {hard_min_res}px).")
            instructions.append("Move closer or upload a higher-resolution smartphone camera photo.")
        if std_luma < 1.5:
            issues.append(f"Image is solid or lacks any visual signal (std={std_luma}).")
            instructions.append("Ensure the camera lens is uncovered and clean.")
        if aspect > max_aspect:
            issues.append(f"Extreme aspect ratio ({aspect:.1f}:1).")
            instructions.append("Frame the plant leaf or canopy centered in a normal portrait/landscape shot.")
    elif mean_luma < min_bright or mean_luma > max_bright or blur_var < min_blur or min_side < min_res or std_luma < min_contrast:
        suitable = False
        status = "Needs better photograph"
        if mean_luma < min_bright:
            issues.append(f"Extreme darkness / underexposure (brightness={mean_luma}).")
            instructions.append("Avoid strong shadows and retake in natural daylight.")
        elif mean_luma > max_bright:
            issues.append(f"Severe overexposure / glare (brightness={mean_luma}).")
            instructions.append("Avoid direct camera flash or harsh sunlight reflection on wet leaves.")
        if blur_var < min_blur:
            issues.append(f"Excessive motion blur detected (laplacian={blur_var}).")
            instructions.append("Keep the leaf in focus and hold the phone steady.")
        if min_side < min_res:
            issues.append(f"Low resolution ({w}x{h}px); target >= {min_res}px.")
            instructions.append("Move closer to the affected leaf.")
        if std_luma < min_contrast and mean_luma >= min_bright and mean_luma <= max_bright:
            issues.append(f"Low tonal contrast / hazy washout (std={std_luma}).")
            instructions.append("Move into even daylight away from backlight glare.")
    elif plant_tissue_ratio < min_tissue:
        suitable = False
        status = "Insufficient visual evidence"
        issues.append(
            f"No clear leaf, stem, or crop foliage detected (plant_tissue_ratio={plant_tissue_ratio})."
        )
        instructions.append("Move closer to the affected leaf so it fills most of the frame.")
        instructions.append("Capture both healthy and affected plant regions when symptoms span multiple parts.")
    else:
        instructions.append("Image quality acceptable for model inspection.")

    return {
        "suitable": suitable,
        "quality_status": status,
        "issues": issues,
        "instructions": instructions,
        "metrics": {
            "width": w,
            "height": h,
            "aspect_ratio": round(aspect, 2),
            "brightness": mean_luma,
            "contrast_std": std_luma,
            "blur_score": blur_var,
            "plant_tissue_ratio": plant_tissue_ratio,
            "edge_score": edge_score,
        },
    }


def validate_upload_bytes(
    file_bytes: bytes,
    cfg: Optional[Dict[str, Any]] = None,
) -> Tuple[Optional[Image.Image], Dict[str, Any]]:
    """Run byte + format validation then field quality assessment cleanly."""
    q = cfg or {}
    img, meta = decode_validated_image(
        file_bytes,
        max_upload_mb=float(q.get("max_upload_mb", 10.0)),
        allowed_formats=q.get("allowed_formats"),
        max_image_pixels=int(q.get("max_image_pixels", 25_000_000)),
    )
    if img is None:
        return None, {
            "suitable": False,
            "quality_status": meta["quality_status"],
            "issues": meta["issues"],
            "instructions": meta["instructions"],
            "metrics": {},
        }
    assessment = assess_field_image_quality(img, q)
    assessment["format"] = meta["format"]
    assessment["size_mb"] = meta["size_mb"]
    return img, assessment
