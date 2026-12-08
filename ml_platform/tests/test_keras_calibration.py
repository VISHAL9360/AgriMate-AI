"""Unit tests for provisional uncalibrated softmax softening in ExistingKerasDiseaseModel."""
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml_platform.keras_adapter import (
    DEFAULT_UNSCALED_PRIOR_SMOOTHING,
    DEFAULT_UNSCALED_TEMPERATURE,
    ExistingKerasDiseaseModel,
    smooth_uncalibrated_probs,
)


def _fake_keras_model(probs_row: np.ndarray):
    arr = np.asarray([probs_row], dtype=np.float32)

    class _StubModel:
        def __call__(self, x, training=False):
            return torch.from_numpy(arr.copy())

    return _StubModel()


def _make_18_class_names():
    return {
        "0": "Apple__Healthy",
        "1": "Apple__scab",
        "2": "Apple__black_rot",
        **{str(i): f"Cassava__class_{i}" for i in range(3, 18)},
    }


def test_smooth_uncalibrated_probs_softens_peaks_and_preserves_order():
    raw = np.array([0.999999] + [1e-7] * 17, dtype=np.float64)
    raw /= raw.sum()
    smoothed = smooth_uncalibrated_probs(
        raw,
        temperature=DEFAULT_UNSCALED_TEMPERATURE,
        prior_smoothing=DEFAULT_UNSCALED_PRIOR_SMOOTHING,
    )
    assert abs(float(smoothed.sum()) - 1.0) < 1e-9
    assert int(np.argmax(smoothed)) == 0
    assert 0.90 < float(smoothed[0]) < 0.95


def test_uncalibrated_keras_adapter_dampens_overconfident_and_flags_borderline(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("ML_KERAS_UNSCALED_TEMP", raising=False)
    monkeypatch.delenv("ML_KERAS_PRIOR_SMOOTHING", raising=False)

    adapter = ExistingKerasDiseaseModel(model_dir=tmp_path, device_preference="cpu")
    adapter.class_names = _make_18_class_names()
    adapter.supported_crops = ["Apple", "Cassava"]
    adapter.loaded = True

    assert adapter.calibrated is False
    assert adapter.temperature == DEFAULT_UNSCALED_TEMPERATURE
    assert adapter.prior_smoothing == DEFAULT_UNSCALED_PRIOR_SMOOTHING

    img = Image.new("RGB", (224, 224), color=(80, 150, 70))

    # 1. Saturated 0.999999 raw probability is softened below 0.95 (never 100.0%)
    adapter.model = _fake_keras_model(np.array([0.999999] + [5e-8] * 17))
    res_peak = adapter.predict(img, include_gradcam=False)
    assert res_peak["calibrated"] is False
    assert res_peak["provisional_smoothing"] is True
    assert res_peak["confidence"] < 0.95
    assert res_peak["prediction_status"] == "Supported prediction"

    # 2. Raw 0.92 (previously marked Confirmed) softens to Needs Verification
    row_border = np.array([0.92, 0.04] + [0.04 / 16.0] * 16)
    adapter.model = _fake_keras_model(row_border)
    res_border = adapter.predict(img, include_gradcam=False)
    assert res_border["confidence"] < 0.80
    assert res_border["prediction_status"] == "Low-confidence prediction"
    assert res_border["expert_review_required"] is True

    # 3. Raw 0.80 noisy/unfamiliar output softens into OOD rejection (< 0.55)
    row_ood = np.array([0.80, 0.12] + [0.08 / 16.0] * 16)
    adapter.model = _fake_keras_model(row_ood)
    res_ood = adapter.predict(img, include_gradcam=False)
    assert res_ood["confidence"] < 0.55
    assert res_ood["ood_rejected"] is True
    assert res_ood["prediction_status"] == "Unknown condition"


def test_env_overrides_clamp_safely_and_temp_json_disables_prior_smoothing(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ML_KERAS_UNSCALED_TEMP", "bad-float")
    monkeypatch.setenv("ML_KERAS_PRIOR_SMOOTHING", "0.9")

    adapter = ExistingKerasDiseaseModel(model_dir=tmp_path, device_preference="cpu")
    assert adapter.temperature == DEFAULT_UNSCALED_TEMPERATURE
    assert adapter.prior_smoothing == 0.25

    # If empirical temperature.json exists, load() activates calibrated=True and prior_smoothing=0.0
    (tmp_path / "best_model.keras").write_bytes(b"stub-keras")
    (tmp_path / "class_names.json").write_text(json.dumps(_make_18_class_names()), encoding="utf-8")
    (tmp_path / "temperature.json").write_text(
        json.dumps({"temperature": 1.25, "calibrated": True}),
        encoding="utf-8",
    )

    class _FakeLoadedModel:
        layers = []

        def to(self, _device):
            return self

        def __call__(self, _x, training=False):
            return torch.tensor([[0.99] + [0.01 / 17.0] * 17], dtype=torch.float32)

    class _FakeKerasBackend:
        @staticmethod
        def backend():
            return "torch"

    class _FakeKerasModels:
        @staticmethod
        def load_model(_path, compile=False):
            return _FakeLoadedModel()

    class _FakeKerasModule:
        backend = _FakeKerasBackend()
        models = _FakeKerasModels()

    monkeypatch.setitem(sys.modules, "keras", _FakeKerasModule())
    cal_adapter = ExistingKerasDiseaseModel(model_dir=tmp_path, device_preference="cpu")
    assert cal_adapter.load() is True
    assert cal_adapter.calibrated is True
    assert cal_adapter.temperature == 1.25
    assert cal_adapter.prior_smoothing == 0.0
