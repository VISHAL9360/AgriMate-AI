"""GPU-accelerated adapter for AgriMate's existing trained 18-class Keras MobileNetV2 model via Keras 3 PyTorch backend."""
import base64
import hashlib
import io
import json
import math
import os
from pathlib import Path
import threading
import time
from typing import Any, Dict, List, Optional

os.environ.setdefault("KERAS_BACKEND", "torch")

import numpy as np
from PIL import Image
import torch


IMG_SIZE = (224, 224)
DEFAULT_UNSCALED_TEMPERATURE = 1.5
DEFAULT_UNSCALED_PRIOR_SMOOTHING = 0.06


def _read_env_float(name: str, default: float, min_val: float, max_val: float) -> float:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        val = float(raw)
    except ValueError:
        return default
    return max(min_val, min(max_val, val))


def smooth_uncalibrated_probs(
    probs: np.ndarray,
    temperature: float = 1.0,
    prior_smoothing: float = 0.0,
) -> np.ndarray:
    """Apply temperature scaling and optional uniform prior smoothing while preserving rank order."""
    p = np.asarray(probs, dtype=np.float64)
    if p.size == 0:
        return p
    if abs(temperature - 1.0) >= 1e-4:
        safe = np.clip(p, 1e-7, 1.0)
        scaled = np.log(safe) / float(temperature)
        scaled -= np.max(scaled)
        exp_s = np.exp(scaled)
        p = exp_s / np.sum(exp_s)
    else:
        total = float(np.sum(p))
        if total > 0.0:
            p = p / total

    eps = max(0.0, min(0.5, float(prior_smoothing)))
    if eps > 0.0 and len(p) > 1:
        p = (1.0 - eps) * p + (eps / float(len(p)))
        p = p / float(np.sum(p))
    return p

CROP_ALIAS_MAP = {
    "apple": "Apple",
    "banana": "Banana",
    "bellpepper": "Bellpepper",
    "bell pepper": "Bellpepper",
    "capsicum": "Bellpepper",
    "carrot": "Carrot",
    "cassava": "Cassava",
    "tapioca": "Cassava",
    "cherry": "Cherry",
}


def _normalize_crop_name(raw_crop: str) -> str:
    cleaned = " ".join(str(raw_crop or "").strip().split())
    low = cleaned.lower()
    return CROP_ALIAS_MAP.get(low, cleaned)


def _encode_gradcam_png_uri(resized_rgb: Image.Image, heat_np: np.ndarray) -> str:
    """Blend normalized 2D Grad-CAM map onto already-resized 224x224 RGB image on CPU."""
    heat_img = Image.fromarray(np.uint8(heat_np * 255)).resize(IMG_SIZE, Image.Resampling.BILINEAR)
    heat_arr = np.asarray(heat_img, dtype=np.float32) / 255.0
    base_arr = np.asarray(resized_rgb, dtype=np.float32)

    overlay_rgb = np.zeros_like(base_arr)
    overlay_rgb[:, :, 0] = 255.0
    overlay_rgb[:, :, 1] = np.clip(255.0 * (1.0 - heat_arr), 0, 255)
    alpha = np.expand_dims(heat_arr * 0.52, axis=-1)
    blended = np.uint8(np.clip(base_arr * (1.0 - alpha) + overlay_rgb * alpha, 0, 255))

    buf = io.BytesIO()
    Image.fromarray(blended).save(buf, format="PNG", compress_level=1)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


class ExistingKerasDiseaseModel:
    """Loads agri/agrimate/backend/ml_model/best_model.keras once at startup on PyTorch CUDA (or CPU fallback)."""

    def __init__(
        self,
        model_dir: Optional[Path] = None,
        device_preference: str = "auto",
    ) -> None:
        repo_root = Path(__file__).resolve().parents[1]
        self.model_dir = model_dir or (repo_root / "agri" / "agrimate" / "backend" / "ml_model")
        best_path = self.model_dir / "best_model.keras"
        final_path = self.model_dir / "plant_disease_model.keras"
        self.model_path = best_path if best_path.exists() else final_path
        self.names_path = self.model_dir / "class_names.json"
        self.temp_path = self.model_dir / "temperature.json"

        pref = (device_preference or os.environ.get("ML_DEVICE", "auto")).strip().lower()
        if pref == "cpu" or not torch.cuda.is_available():
            self.device = torch.device("cpu")
        else:
            self.device = torch.device("cuda:0")

        self._lock = threading.Lock()
        self.model: Any = None
        self.grad_base: Any = None
        self.head_layers: List[Any] = []
        self.class_names: Dict[str, str] = {}
        self.supported_crops: List[str] = []
        self.temperature: float = _read_env_float(
            "ML_KERAS_UNSCALED_TEMP", DEFAULT_UNSCALED_TEMPERATURE, 1.0, 5.0
        )
        self.prior_smoothing: float = _read_env_float(
            "ML_KERAS_PRIOR_SMOOTHING", DEFAULT_UNSCALED_PRIOR_SMOOTHING, 0.0, 0.25
        )
        self.calibrated: bool = False
        self.loaded: bool = False
        self.load_error: Optional[str] = None
        self.load_ms: Optional[float] = None
        self.model_sha256: Optional[str] = None
        self.vram_allocated_mb: float = 0.0

    def artifacts_present(self) -> bool:
        return self.model_path.exists() and self.names_path.exists()

    def load(self) -> bool:
        """Load the existing .keras model once into target device memory and run forward + Grad-CAM warmup."""
        with self._lock:
            if self.loaded and self.model is not None:
                return True
            if not self.artifacts_present():
                self.load_error = f"Existing Keras artifacts missing in {self.model_dir}"
                self.loaded = False
                return False
            t0 = time.perf_counter()
            try:
                os.environ["KERAS_BACKEND"] = "torch"
                import keras

                if keras.backend.backend() != "torch":
                    raise RuntimeError(f"Expected Keras torch backend, got '{keras.backend.backend()}'")

                self.class_names = json.loads(self.names_path.read_text(encoding="utf-8"))
                crops = {_normalize_crop_name(v.split("__")[0]) for v in self.class_names.values() if "__" in v}
                self.supported_crops = sorted(crops)

                if self.temp_path.exists():
                    try:
                        tdata = json.loads(self.temp_path.read_text(encoding="utf-8"))
                        t_val = float(tdata.get("temperature", 1.0))
                        if t_val > 0:
                            self.temperature = t_val
                            self.calibrated = bool(tdata.get("calibrated", True))
                            if self.calibrated:
                                self.prior_smoothing = 0.0
                    except (OSError, ValueError, TypeError):
                        pass

                h = hashlib.sha256()
                with open(self.model_path, "rb") as f:
                    for chunk in iter(lambda: f.read(65536), b""):
                        h.update(chunk)
                self.model_sha256 = h.hexdigest()

                loaded_model = keras.models.load_model(self.model_path, compile=False)
                loaded_model.to(self.device)
                self.model = loaded_model

                if getattr(loaded_model, "layers", None) and hasattr(loaded_model.layers[0], "layers"):
                    base_layer = loaded_model.layers[0]
                    last_conv = None
                    for lyr in reversed(base_layer.layers):
                        out_t = getattr(lyr, "output", None)
                        if out_t is not None and len(getattr(out_t, "shape", ())) == 4:
                            last_conv = lyr
                            break
                    if last_conv is not None:
                        gb = keras.Model(inputs=base_layer.inputs, outputs=[last_conv.output, base_layer.output])
                        gb.to(self.device)
                        self.grad_base = gb
                        self.head_layers = list(loaded_model.layers[1:])

                # Warmup both forward and Grad-CAM backward kernels once at startup
                warmup = torch.zeros((1, IMG_SIZE[0], IMG_SIZE[1], 3), dtype=torch.float32, device=self.device)
                if self.grad_base is not None and self.head_layers:
                    conv_out, base_out = self.grad_base(warmup, training=False)
                    conv_out.retain_grad()
                    hw = base_out
                    for hl in self.head_layers:
                        hw = hl(hw, training=False)
                    hw[0, 0].backward()
                    self.model.zero_grad(set_to_none=True)
                else:
                    with torch.inference_mode():
                        _ = self.model(warmup, training=False)

                if self.device.type == "cuda":
                    torch.cuda.synchronize(self.device)
                    self.vram_allocated_mb = round(torch.cuda.memory_allocated(self.device) / (1024 * 1024), 2)

                self.load_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                self.loaded = True
                self.load_error = None
                return True
            except Exception as exc:
                self.loaded = False
                self.model = None
                self.grad_base = None
                self.load_error = f"Failed to load existing Keras model: {type(exc).__name__}: {exc}"
                return False

    def info(self) -> Dict[str, Any]:
        return {
            "active": self.loaded,
            "model_file": self.model_path.name if self.model_path.exists() else None,
            "model_path": str(self.model_path),
            "model_sha256": self.model_sha256,
            "architecture": "MobileNetV2 (Keras 3.14.1 / PyTorch Backend)",
            "device": str(self.device),
            "gpu_name": torch.cuda.get_device_name(self.device) if self.device.type == "cuda" else None,
            "classes_count": len(self.class_names),
            "supported_crops": self.supported_crops,
            "classes": list(self.class_names.values()),
            "calibrated": self.calibrated,
            "provisional_smoothing": not self.calibrated,
            "temperature": self.temperature,
            "prior_smoothing": self.prior_smoothing,
            "load_ms": self.load_ms,
            "vram_allocated_mb": self.vram_allocated_mb,
            "load_error": self.load_error,
        }

    def predict(
        self,
        rgb_img: Image.Image,
        crop_hint: Optional[str] = None,
        include_gradcam: bool = True,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        if not self.loaded and not self.load():
            return {
                "status": "model_unavailable",
                "prediction_status": "Model unavailable",
                "message": self.load_error or "Existing Keras model failed to load.",
                "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }

        norm_hint = _normalize_crop_name(crop_hint) if crop_hint and crop_hint.strip() else None
        if norm_hint and norm_hint not in self.supported_crops:
            return {
                "status": "model_unavailable",
                "prediction_status": "Unsupported crop",
                "crop": norm_hint,
                "message": (
                    f"Crop '{norm_hint}' is outside the existing 18-class model scope "
                    f"({', '.join(self.supported_crops)})."
                ),
                "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }

        resized = rgb_img.resize(IMG_SIZE, Image.Resampling.BILINEAR) if rgb_img.size != IMG_SIZE else rgb_img
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        batch = np.expand_dims(arr, 0)

        heat_np: Optional[np.ndarray] = None
        want_cam = bool(include_gradcam and self.grad_base is not None and self.head_layers)

        with self._lock:
            xt = torch.from_numpy(batch).to(self.device)
            if want_cam:
                # Single forward pass capturing conv activations + class probabilities
                conv_out, base_out = self.grad_base(xt, training=False)
                conv_out.retain_grad()
                h = base_out
                for hl in self.head_layers:
                    h = hl(h, training=False)
                probs = h[0].detach().cpu().numpy().astype(np.float64)
            else:
                with torch.inference_mode():
                    raw_out = self.model(xt, training=False)
                probs = raw_out[0].detach().cpu().numpy().astype(np.float64)

            probs = smooth_uncalibrated_probs(
                probs,
                temperature=self.temperature,
                prior_smoothing=0.0 if self.calibrated else self.prior_smoothing,
            )

            order = np.argsort(probs)[::-1]
            top_idx = int(order[0])
            second_idx = int(order[1]) if len(order) > 1 else top_idx
            top_prob = float(probs[top_idx])
            second_prob = float(probs[second_idx]) if len(order) > 1 else 0.0
            margin = top_prob - second_prob

            safe_p = np.clip(probs, 1e-12, 1.0)
            entropy = float(-np.sum(safe_p * np.log(safe_p)))
            norm_entropy = entropy / max(1e-9, math.log(len(probs)))

            raw_label = self.class_names.get(str(top_idx), f"Class_{top_idx}")
            predicted_crop = _normalize_crop_name(raw_label.split("__")[0]) if "__" in raw_label else "Unknown"
            crop_mismatch = bool(norm_hint and predicted_crop != norm_hint)
            ood_rejected = top_prob < 0.55 or norm_entropy > 0.72 or margin < 0.08

            if want_cam and not ood_rejected:
                try:
                    self.model.zero_grad(set_to_none=True)
                    h[0, top_idx].backward()
                    grads = conv_out.grad
                    if grads is not None:
                        pooled = grads.mean(dim=(0, 1, 2))
                        heatmap = torch.sum(conv_out[0] * pooled, dim=-1).clamp(min=0)
                        max_val = float(heatmap.max().item())
                        if max_val > 1e-8:
                            heat_np = (heatmap / max_val).detach().cpu().numpy()
                except Exception:
                    heat_np = None
                finally:
                    self.model.zero_grad(set_to_none=True)
            elif want_cam:
                self.model.zero_grad(set_to_none=True)

            if self.device.type == "cuda":
                torch.cuda.synchronize(self.device)

        # CPU PNG encoding runs outside the GPU lock so concurrent inference requests aren't blocked
        gradcam_uri = _encode_gradcam_png_uri(resized, heat_np) if heat_np is not None else None

        top3 = [
            {
                "label": self.class_names.get(str(int(i)), f"Class_{int(i)}"),
                "confidence": round(float(probs[int(i)]), 4),
            }
            for i in order[:3]
        ]

        strong_threshold = 0.80 if self.calibrated else 0.85
        min_margin = 0.12 if self.calibrated else 0.20
        max_entropy = 0.50 if self.calibrated else 0.40

        if ood_rejected:
            pred_status = "Unknown condition"
            evidence_tier = "Insufficient or out-of-distribution evidence"
            expert_review = True
            final_cond = "unknown"
        elif crop_mismatch or top_prob < strong_threshold or margin < min_margin or norm_entropy > max_entropy:
            pred_status = "Low-confidence prediction"
            evidence_tier = "Moderate visual evidence"
            expert_review = True
            final_cond = raw_label
        else:
            pred_status = "Supported prediction"
            evidence_tier = "Strong visual evidence"
            expert_review = False
            final_cond = raw_label

        return {
            "status": "completed",
            "prediction_status": pred_status,
            "evidence_tier": evidence_tier,
            "crop": predicted_crop if not ood_rejected else (norm_hint or "unknown"),
            "crop_confidence": round(top_prob, 4),
            "predicted_condition": final_cond,
            "confidence": round(top_prob, 4),
            "ood_rejected": ood_rejected,
            "expert_review_required": expert_review,
            "top3": top3,
            "gradcam_overlay": gradcam_uri,
            "gradcam_available": gradcam_uri is not None,
            "calibrated": self.calibrated,
            "provisional_smoothing": not self.calibrated,
            "temperature": self.temperature,
            "device": str(self.device),
            "entropy": round(norm_entropy, 4),
            "margin": round(margin, 4),
            "crop_mismatch": crop_mismatch,
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }
