"""True cross-process Express backend -> live FastAPI -> HierarchicalModelRouter integration test."""
import base64
import json
import os
from pathlib import Path
import socket
import subprocess
import threading
import time

import pytest
import uvicorn

from ml_platform.api.app import create_app
from ml_platform.architectures import benchmark_three_architectures
from ml_platform.tests.test_ml_platform import _create_synthetic_splits, _img_bytes, _make_leaf_image


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_live_express_to_fastapi_hierarchical_router_roundtrip(tmp_path: Path, monkeypatch):
    # Train tiny isolated synthetic hierarchical bundle in tmp_path
    splits = _create_synthetic_splits(tmp_path)
    cfg = {
        "project": {"seed": 42, "version": "1.0.0"},
        "preprocessing": {"image_size": 96},
        "training": {"device": "cpu", "head_epochs": 1, "finetune_epochs": 1, "batch_size": 8, "pretrained_default": False},
        "calibration_ood": {"strong_confidence_threshold": 0.70, "low_confidence_threshold": 0.40, "min_top2_margin": 0.05},
    }
    models_work = tmp_path / "models"
    benchmark_three_architectures(splits, work_dir=models_work, backbone_name="tiny_cnn", config=cfg)

    monkeypatch.setenv("AGRIMATE_ENV", "production")
    monkeypatch.setenv("ML_API_KEY", "e2e-shared-secret")

    port = _free_port()
    app = create_app(models_root_override=models_work / "hierarchical", environment_override="production")
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    try:
        # Wait briefly until socket is listening
        deadline = time.time() + 10.0
        while time.time() < deadline:
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                    break
            except OSError:
                time.sleep(0.1)

        repo_root = Path(__file__).resolve().parents[2]
        disease_ml_uri = (repo_root / "agri" / "agrimate" / "backend" / "utils" / "diseaseMl.js").as_uri()
        valid_b64 = base64.b64encode(_img_bytes(_make_leaf_image(seed=10, size=192, healthy=False))).decode("ascii")
        blur_b64 = base64.b64encode(_img_bytes(_make_leaf_image(seed=4, blur=True))).decode("ascii")

        node_script = tmp_path / "e2e_express_probe.mjs"
        node_script.write_text(
            f"""
import assert from 'node:assert/strict';
import {{ analyzeDiseaseImage }} from '{disease_ml_uri}';

const validReq = (crop = '', reqId = '') => ({{
  file: {{ buffer: Buffer.from('{valid_b64}', 'base64'), mimetype: 'image/jpeg', originalname: 'field.jpg', size: 1000 }},
  body: crop ? {{ cropType: crop }} : {{}},
  query: {{}},
  headers: reqId ? {{ 'x-request-id': reqId }} : {{}},
  user: {{ id: 'farmer-e2e' }},
}});
const blurReq = {{
  file: {{ buffer: Buffer.from('{blur_b64}', 'base64'), mimetype: 'image/jpeg', originalname: 'blur.jpg', size: 1000 }},
  body: {{}},
  query: {{}},
  headers: {{}},
  user: {{ id: 'farmer-e2e' }},
}};

const opts = {{ mlUrl: 'http://127.0.0.1:{port}', apiKey: 'e2e-shared-secret' }};

// 1. Valid Paddy alias -> Express -> FastAPI -> rice_paddy model
const okRes = await analyzeDiseaseImage(validReq('Paddy', 'E2E-REQ-01'), opts);
assert.equal(okRes.usedRealAI, true);
assert.equal(okRes.crop, 'Rice / Paddy');
assert.equal(okRes.requestId, 'E2E-REQ-01');
assert.ok(okRes.severity === 'Healthy' || okRes.severity === 'Severity unavailable');

// 2. Blurry image -> FastAPI 422 -> Express rejected: true
const rejRes = await analyzeDiseaseImage(blurReq, opts);
assert.equal(rejRes.rejected, true);
assert.equal(rejRes.status, 422);

// 3. Unsupported crop -> FastAPI 503 -> Express unavailable: true (no fake disease)
const unsubRes = await analyzeDiseaseImage(validReq('Pineapple'), {{ ...opts, forceReanalyze: true }});
assert.equal(unsubRes.unavailable, true);
assert.equal(unsubRes.modelUnavailable, true);
assert.equal(unsubRes.status, 503);

// 4. Wrong API key -> FastAPI 401 -> Express authError rejected cleanly
const badAuth = await analyzeDiseaseImage(validReq('Tomato'), {{ mlUrl: 'http://127.0.0.1:{port}', apiKey: 'wrong-key' }});
assert.equal(badAuth.unavailable, true);
assert.equal(badAuth.status, 401);

console.log(JSON.stringify({{ okCrop: okRes.crop, rejStatus: rejRes.status, unsubStatus: unsubRes.status, badAuthStatus: badAuth.status }}));
""",
            encoding="utf-8",
        )

        env = dict(os.environ)
        env["NODE_ENV"] = "production"
        proc = subprocess.run(
            ["node", str(node_script)],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            timeout=20,
            env=env,
            check=False,
        )
        assert proc.returncode == 0, f"Node integration failed:\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
        parsed = json.loads(proc.stdout.strip().splitlines()[-1])
        assert parsed["okCrop"] == "Rice / Paddy"
        assert parsed["rejStatus"] == 422
        assert parsed["unsubStatus"] == 503
        assert parsed["badAuthStatus"] == 401
    finally:
        server.should_exit = True
        thread.join(timeout=3.0)
