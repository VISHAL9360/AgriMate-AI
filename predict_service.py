"""
Plant Disease Prediction Service
Runs on http://127.0.0.1:5050 (override host/port via ML_HOST / ML_PORT)
POST /predict  — multipart form with field 'image'
GET  /health   — readiness check

Implements Document 01 ML protections:
- Pre-inference image quality validation (dimensions, format, blur, lighting, foliage heuristic)
- Confidence calibration (temperature scaling if temperature.json present) + uncertainty status
- Grad-CAM visual explanation heatmap overlay when TF conv layers are available
- Optional X-API-Key authentication & bounded payload limits
"""
import base64
import hmac
import io
import json
import os
import threading

import numpy as np
from flask import Flask, jsonify, request
from PIL import Image, ImageOps, UnidentifiedImageError

BASE_DIR    = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR   = os.path.join(BASE_DIR, "agri", "agrimate", "backend", "ml_model")
BEST_PATH   = os.path.join(MODEL_DIR, "best_model.keras")
FINAL_PATH  = os.path.join(MODEL_DIR, "plant_disease_model.keras")
MODEL_PATH  = os.environ.get("MODEL_PATH") or (BEST_PATH if os.path.exists(BEST_PATH) else FINAL_PATH)
NAMES_PATH  = os.path.join(MODEL_DIR, "class_names.json")
TEMP_PATH   = os.path.join(MODEL_DIR, "temperature.json")

IMG_SIZE             = (224, 224)
MIN_DIMENSION        = int(os.environ.get("ML_MIN_DIM", "96"))
MAX_ASPECT_RATIO     = float(os.environ.get("ML_MAX_ASPECT", "4.0"))
MIN_BLUR_VARIANCE    = float(os.environ.get("ML_MIN_BLUR_VAR", "18.0"))
MIN_BRIGHTNESS       = float(os.environ.get("ML_MIN_LUMA", "30.0"))
MAX_BRIGHTNESS       = float(os.environ.get("ML_MAX_LUMA", "238.0"))
MIN_FOLIAGE_RATIO    = float(os.environ.get("ML_MIN_FOLIAGE_RATIO", "0.06"))
CONFIRMED_THRESHOLD  = float(os.environ.get("ML_CONFIRMED_PCT", "80.0"))
UNCERTAIN_THRESHOLD  = float(os.environ.get("ML_UNCERTAIN_PCT", "50.0"))
MIN_MARGIN_PCT       = float(os.environ.get("ML_MIN_MARGIN_PCT", "12.0"))
API_KEY              = os.environ.get("ML_API_KEY", "").strip()
ALLOWED_FORMATS      = {"JPEG", "JPG", "PNG", "WEBP", "BMP"}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB max upload

model = None
class_names = {}
calibration_info = {"temperature": 1.0, "calibrated": False}
_model_lock = threading.Lock()


def load_artifacts():
    """Load Keras model, class names, and optional temperature calibration once."""
    global model, class_names, calibration_info
    with _model_lock:
        if model is None:
            import tensorflow as tf

            print(f"Loading model from {MODEL_PATH}…")
            model = tf.keras.models.load_model(MODEL_PATH)
        if not class_names:
            with open(NAMES_PATH, encoding="utf-8") as f:
                class_names = json.load(f)  # {index_str: "ClassName"}
            print(f"Model ready — {len(class_names)} classes")
        if os.path.exists(TEMP_PATH):
            try:
                with open(TEMP_PATH, encoding="utf-8") as f:
                    data = json.load(f)
                t = float(data.get("temperature", 1.0))
                if t > 0:
                    calibration_info = {"temperature": t, "calibrated": bool(data.get("calibrated", True))}
            except (OSError, ValueError, TypeError):
                pass


def _decode_rgb_image(file_bytes):
    """Validate format/bytes, fix EXIF orientation, and composite alpha onto white RGB."""
    if not file_bytes:
        raise ValueError("Empty image file")

    with Image.open(io.BytesIO(file_bytes)) as raw_img:
        fmt = (raw_img.format or "").upper()
        if fmt and fmt not in ALLOWED_FORMATS:
            raise ValueError(f"Unsupported image format '{fmt}'. Upload JPG, PNG, or WebP.")
        img = ImageOps.exif_transpose(raw_img)
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            rgba = img.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            img = bg
        else:
            img = img.convert("RGB")
        return img, fmt or "UNKNOWN"


def validate_image_quality(img):
    """Run deterministic pre-inference image quality & foliage presence checks.

    Returns dict with: suitable (bool), issues (list), metrics (dict), recommendation (str).
    Note: foliage_ratio is a color-based heuristic pre-filter, not a trained leaf detector.
    """
    w, h = img.size
    issues = []

    if min(w, h) < MIN_DIMENSION:
        issues.append(f"Image resolution is too small ({w}x{h}); capture at least {MIN_DIMENSION}x{MIN_DIMENSION}px.")

    aspect = max(w, h) / max(1, min(w, h))
    if aspect > MAX_ASPECT_RATIO:
        issues.append(f"Image aspect ratio ({aspect:.1f}:1) is too extreme; frame the leaf centered in view.")

    probe = img.resize(IMG_SIZE, Image.Resampling.BILINEAR)
    arr = np.asarray(probe, dtype=np.float32)

    # Luminance (Rec. 601)
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    mean_luma = float(np.mean(gray))
    std_luma = float(np.std(gray))

    if mean_luma < MIN_BRIGHTNESS:
        issues.append("Image is too dark; take the photo in natural daylight.")
    elif mean_luma > MAX_BRIGHTNESS:
        issues.append("Image is overexposed or blank white; avoid harsh glare.")

    if std_luma < 6.0:
        issues.append("Image has almost no visual detail or contrast.")

    # Discrete 2D Laplacian variance for blur detection
    center = gray[1:-1, 1:-1]
    lap = (
        gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
        - 4.0 * center
    )
    blur_var = float(np.var(lap))
    if blur_var < MIN_BLUR_VARIANCE:
        issues.append("Image appears too blurry; hold the camera steady and refocus on the leaf.")

    # Plant / foliage color heuristic (green, yellow-green, or earthy brown leaf tones)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    green_leaf = (g > b + 8.0) & (g >= r * 0.85) & (g > 35.0)
    warm_leaf  = (r > b + 15.0) & (g > b + 5.0) & (r > 50.0) & (r < 245.0)
    foliage_ratio = float(np.mean(green_leaf | warm_leaf))

    if foliage_ratio < MIN_FOLIAGE_RATIO:
        issues.append("No clear leaf or crop tissue detected; capture a close-up of the plant leaf or fruit.")

    suitable = len(issues) == 0
    return {
        "suitable": suitable,
        "issues": issues,
        "metrics": {
            "width": w,
            "height": h,
            "brightness": round(mean_luma, 1),
            "contrast": round(std_luma, 1),
            "blur_score": round(blur_var, 1),
            "foliage_ratio": round(foliage_ratio, 3),
        },
        "recommendation": (
            "Image quality verified."
            if suitable
            else "Please upload a sharp, well-lit close-up photo of a single leaf or crop part in natural daylight."
        ),
    }


def preprocess(file_bytes):
    """Decode, resize to IMG_SIZE, and normalize to [0, 1] float32 tensor."""
    img, _ = _decode_rgb_image(file_bytes)
    resized = img.resize(IMG_SIZE, Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    return np.expand_dims(arr, 0)


def apply_temperature_scaling(probs, temperature):
    """Apply post-hoc temperature scaling to softmax probabilities."""
    if abs(temperature - 1.0) < 1e-4:
        return probs
    safe = np.clip(probs, 1e-7, 1.0)
    scaled = np.log(safe) / float(temperature)
    scaled -= np.max(scaled)
    exp_s = np.exp(scaled)
    return exp_s / np.sum(exp_s)


def assess_prediction_status(top_conf, second_conf):
    """Classify confidence into Confirmed, Needs Verification, or Uncertain."""
    margin = top_conf - second_conf
    if top_conf < UNCERTAIN_THRESHOLD:
        return (
            "Uncertain",
            "Model confidence is low; this image may represent an unknown crop, mixed infection, or unfamiliar angle.",
            "Capture another close-up photo in natural daylight and consult a local agronomist or KVK.",
        )
    if top_conf < CONFIRMED_THRESHOLD or margin < MIN_MARGIN_PCT:
        return (
            "Needs Verification",
            "Similar leaf symptoms can occur across multiple diseases; secondary candidates have close scores.",
            "Capture another photo in natural daylight or verify with a local agriculture officer before applying chemicals.",
        )
    return (
        "Confirmed",
        "High separation over competing disease classes.",
        "Follow recommended management practices and monitor leaf progression.",
    )


def compute_gradcam_overlay(rgb_img, tensor, class_idx):
    """Generate a base64 PNG Grad-CAM heatmap overlay when TensorFlow conv layers are present."""
    try:
        import tensorflow as tf

        if not hasattr(model, "layers") or not model.layers:
            return None

        base_layer = model.layers[0]
        if not hasattr(base_layer, "layers"):
            return None

        # Find the last 4D convolutional/activation layer in MobileNetV2 backbone
        last_conv = None
        for layer in reversed(base_layer.layers):
            out_shape = getattr(layer, "output_shape", None)
            if isinstance(out_shape, tuple) and len(out_shape) == 4:
                last_conv = layer
                break
        if last_conv is None:
            return None

        conv_model = tf.keras.Model(base_layer.inputs, [last_conv.output, base_layer.output])
        head_layers = model.layers[1:]

        with tf.GradientTape() as tape:
            x = tf.cast(tensor, tf.float32)
            conv_out, base_out = conv_model(x, training=False)
            tape.watch(conv_out)
            h = base_out
            for hl in head_layers:
                h = hl(h, training=False)
            class_score = h[:, class_idx]

        grads = tape.gradient(class_score, conv_out)
        if grads is None:
            return None

        pooled = tf.reduce_mean(grads, axis=(0, 1, 2))
        heatmap = tf.reduce_sum(conv_out[0] * pooled, axis=-1)
        heatmap = np.maximum(heatmap.numpy(), 0)
        max_val = float(np.max(heatmap))
        if max_val <= 1e-8:
            return None
        heatmap /= max_val

        # Resize heatmap and blend red/amber highlight onto RGB leaf image
        heat_img = Image.fromarray(np.uint8(heatmap * 255)).resize(IMG_SIZE, Image.Resampling.BILINEAR)
        heat_arr = np.asarray(heat_img, dtype=np.float32) / 255.0
        base_arr = np.asarray(rgb_img.resize(IMG_SIZE, Image.Resampling.BILINEAR), dtype=np.float32)

        overlay_rgb = np.zeros_like(base_arr)
        overlay_rgb[:, :, 0] = 255.0
        overlay_rgb[:, :, 1] = np.clip(255.0 * (1.0 - heat_arr), 0, 255)
        overlay_rgb[:, :, 2] = 0.0

        alpha = np.expand_dims(heat_arr * 0.52, axis=-1)
        blended = np.uint8(np.clip(base_arr * (1.0 - alpha) + overlay_rgb * alpha, 0, 255))

        buf = io.BytesIO()
        Image.fromarray(blended).save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return None


def _is_authorized():
    if not API_KEY:
        return True
    provided = request.headers.get("X-API-Key", "")
    return hmac.compare_digest(provided, API_KEY)


@app.route("/predict", methods=["POST"])
def predict():
    if not _is_authorized():
        return jsonify({"error": "Unauthorized"}), 401

    if "image" not in request.files:
        return jsonify({"error": "No image file provided"}), 400

    data = request.files["image"].read()
    if not data:
        return jsonify({"error": "Empty image file"}), 400

    try:
        rgb_img, img_format = _decode_rgb_image(data)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return jsonify({"error": f"Invalid image file: {exc}"}), 400

    skip_quality = request.args.get("skip_quality", "").lower() == "true"
    quality = validate_image_quality(rgb_img)
    if not skip_quality and not quality["suitable"]:
        return jsonify({
            "error": quality["issues"][0],
            "status": "Image Rejected",
            "quality": quality,
            "recommendation": quality["recommendation"],
        }), 422

    resized = rgb_img.resize(IMG_SIZE, Image.Resampling.BILINEAR)
    tensor = np.expand_dims(np.asarray(resized, dtype=np.float32) / 255.0, 0)

    load_artifacts()
    with _model_lock:
        raw_preds = np.asarray(model.predict(tensor, verbose=0)[0], dtype=np.float32)

    preds = apply_temperature_scaling(raw_preds, calibration_info["temperature"])
    top3_idx = np.argsort(preds)[::-1][:3]
    results = [
        {
            "class": class_names.get(str(int(i)), f"Class_{int(i)}"),
            "confidence": round(float(preds[i]) * 100, 2),
        }
        for i in top3_idx
    ]

    top = results[0]
    second_conf = results[1]["confidence"] if len(results) > 1 else 0.0
    pred_status, status_msg, status_rec = assess_prediction_status(top["confidence"], second_conf)
    gradcam_uri = compute_gradcam_overlay(rgb_img, tensor, int(top3_idx[0]))

    return jsonify({
        "prediction": top["class"],
        "confidence": top["confidence"],
        "status": pred_status,
        "status_message": status_msg,
        "recommendation": status_rec,
        "calibrated": calibration_info["calibrated"],
        "temperature": calibration_info["temperature"],
        "is_healthy": "healthy" in top["class"].lower(),
        "low_confidence": pred_status != "Confirmed",
        "architecture": "MobileNetV2",
        "image_format": img_format,
        "quality": quality,
        "gradcam_overlay": gradcam_uri,
        "gradcam_available": gradcam_uri is not None,
        "top3": results,
    })


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "model_loaded": model is not None,
        "classes": len(class_names),
        "calibrated": calibration_info["calibrated"],
        "architecture": "MobileNetV2",
    })


if __name__ == "__main__":
    load_artifacts()
    host = os.environ.get("ML_HOST", "127.0.0.1")
    port = int(os.environ.get("ML_PORT", "5050"))
    app.run(host=host, port=port, debug=False, threaded=True)
