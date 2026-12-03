"""Model export and optimization (TorchScript, INT8 dynamic quantization, optional ONNX Runtime) + latency benchmark."""
import importlib.util
from pathlib import Path
import time
from typing import Any, Dict, List, Optional

import numpy as np
import torch
import torch.nn as nn

try:
    from .backbones import build_backbone_classifier
except ImportError:  # pragma: no cover
    from backbones import build_backbone_classifier


ONNX_AVAILABLE = importlib.util.find_spec("onnx") is not None and importlib.util.find_spec("onnxruntime") is not None


def _measure_cpu_latency_ms(fn, sample_tensor: torch.Tensor, warmup: int = 2, runs: int = 12) -> float:
    for _ in range(warmup):
        _ = fn(sample_tensor)
    t0 = time.perf_counter()
    for _ in range(runs):
        _ = fn(sample_tensor)
    return round(((time.perf_counter() - t0) / runs) * 1000.0, 3)


def export_and_benchmark_optimizations(
    bundle_dir: Path,
    eval_tensors: Optional[torch.Tensor] = None,
    eval_labels: Optional[np.ndarray] = None,
    max_allowed_recall_drop: float = 0.02,
) -> Dict[str, Any]:
    """Export TorchScript + INT8 dynamic quantized artifacts and compare size, CPU latency, and parity."""
    ckpt_path = bundle_dir / "model.pt"
    if not ckpt_path.exists():
        raise FileNotFoundError(f"Missing model weights: {ckpt_path}")

    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=True)
    img_size = int(ckpt.get("image_size", 224))
    model = build_backbone_classifier(ckpt["backbone_name"], num_classes=len(ckpt["class_names"]), pretrained=False)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()

    probe = eval_tensors[:1] if eval_tensors is not None and len(eval_tensors) > 0 else torch.randn(1, 3, img_size, img_size)
    with torch.no_grad():
        fp32_lat = _measure_cpu_latency_ms(model, probe)
    fp32_size_mb = round(ckpt_path.stat().st_size / (1024 * 1024), 3)

    # 1. TorchScript export
    ts_path = bundle_dir / "model_torchscript.pt"
    with torch.no_grad():
        traced = torch.jit.trace(model, probe)
    traced.save(str(ts_path))
    ts_size_mb = round(ts_path.stat().st_size / (1024 * 1024), 3)
    with torch.no_grad():
        ts_lat = _measure_cpu_latency_ms(traced, probe)

    # 2. Dynamic INT8 Quantization (Linear layers)
    int8_path = bundle_dir / "model_int8.pt"
    quantized = torch.ao.quantization.quantize_dynamic(model, {nn.Linear}, dtype=torch.qint8)
    torch.save(quantized.state_dict(), int8_path)
    int8_size_mb = round(int8_path.stat().st_size / (1024 * 1024), 3)
    with torch.no_grad():
        int8_lat = _measure_cpu_latency_ms(quantized, probe)

    # Accuracy parity check on held-out tensors if provided
    parity: Dict[str, Any] = {"evaluated": False}
    deployment_recommended = "fp32"
    if eval_tensors is not None and eval_labels is not None and len(eval_tensors) > 0:
        with torch.no_grad():
            fp32_preds = np.argmax(model(eval_tensors).numpy(), axis=1)
            ts_preds = np.argmax(traced(eval_tensors).numpy(), axis=1)
            int8_preds = np.argmax(quantized(eval_tensors).numpy(), axis=1)
        fp32_acc = float(np.mean(fp32_preds == eval_labels))
        ts_acc = float(np.mean(ts_preds == eval_labels))
        int8_acc = float(np.mean(int8_preds == eval_labels))
        acc_drop = round(fp32_acc - int8_acc, 4)
        parity = {
            "evaluated": True,
            "fp32_accuracy": round(fp32_acc, 4),
            "torchscript_accuracy": round(ts_acc, 4),
            "int8_accuracy": round(int8_acc, 4),
            "int8_accuracy_drop": acc_drop,
            "int8_approved": acc_drop <= max_allowed_recall_drop,
        }
        if parity["int8_approved"] and int8_lat <= fp32_lat:
            deployment_recommended = "int8_dynamic"
        else:
            deployment_recommended = "torchscript"
    else:
        deployment_recommended = "torchscript"

    # 3. Optional ONNX export if installed
    onnx_info: Dict[str, Any] = {"available": ONNX_AVAILABLE, "exported": False}
    if ONNX_AVAILABLE:
        try:
            onnx_path = bundle_dir / "model.onnx"
            torch.onnx.export(model, probe, str(onnx_path), input_names=["image"], output_names=["logits"])
            onnx_info = {"available": True, "exported": True, "path": str(onnx_path), "size_mb": round(onnx_path.stat().st_size / (1024 * 1024), 3)}
        except Exception as exc:
            onnx_info = {"available": True, "exported": False, "error": str(exc)}

    return {
        "fp32": {"size_mb": fp32_size_mb, "cpu_latency_ms": fp32_lat},
        "torchscript": {"path": str(ts_path), "size_mb": ts_size_mb, "cpu_latency_ms": ts_lat},
        "int8_dynamic": {"path": str(int8_path), "size_mb": int8_size_mb, "cpu_latency_ms": int8_lat},
        "onnx": onnx_info,
        "accuracy_parity": parity,
        "recommended_runtime": deployment_recommended,
    }
