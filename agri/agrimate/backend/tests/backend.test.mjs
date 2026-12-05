import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';

import intelligenceRoutes from '../routes/intelligence.js';
import soilRoutes from '../routes/soil.js';
import cropRoutes from '../routes/crops.js';
import analysisRoutes from '../routes/analysis.js';
import {
  analyzeDiseaseImage,
  analyzeSoilImage,
  callCropRecommendService,
  callFertilizerRecommendService,
  callSeasonalRiskService,
  callYieldPredictService,
  mapTFResult,
  resolveMlBaseUrl,
} from '../utils/diseaseMl.js';
import {
  clearQueueForTests,
  enqueueInferenceJob,
  getInferenceJob,
  getQueueStatus,
} from '../utils/inferenceQueue.js';
import {
  clearTraceCaches,
  findRecentDuplicatePrediction,
  getActiveRegistryMetadata,
  hashImageBuffer,
} from '../utils/modelRegistry.js';

const SAMPLE_BUF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02, 0x03]);

function makeReq({ body = {}, query = {}, headers = {}, userId = 'farmer-1', buf = SAMPLE_BUF } = {}) {
  return {
    file: buf ? { buffer: buf, mimetype: 'image/jpeg', originalname: 'leaf.jpg', size: buf.length } : null,
    body,
    query,
    headers,
    user: { id: userId },
  };
}

test('ML service reachable returns normalized FastAPI response without inferring severity from confidence', async () => {
  clearTraceCaches();
  const fakeFetch = async (url, opts) => {
    assert.ok(url.endsWith('/predict/complete'));
    assert.ok(!url.includes('skip_quality=true'));
    assert.equal(opts.headers['X-API-Key'], 'test-key');
    return {
      status: 200,
      ok: true,
      json: async () => ({
        request_id: 'AGR-REQ-123456',
        status: 'completed',
        prediction_status: 'Supported prediction',
        crop: 'Rice / Paddy',
        crop_confidence: 0.94,
        condition_type: 'fungal_disease',
        predicted_condition: 'Rice Blast',
        confidence: 0.91,
        top3: [{ label: 'Rice Blast', confidence: 0.91 }],
        evidence_tier: 'Strong visual evidence',
        image_quality: 'Acceptable',
        quality_details: { suitable: true, quality_status: 'Acceptable' },
        severity: null,
        severity_status: 'Severity unavailable',
        affected_area_pct: null,
        localization_status: 'Localization unavailable',
        expert_review_required: false,
        model_version: 'hierarchical-router-v1',
        dataset_version: '1.0.0',
        limitations: ['Confirm visually in field.'],
      }),
    };
  };

  const res = await analyzeDiseaseImage(makeReq({ query: { skipQuality: 'true' } }), {
    fetchImpl: fakeFetch,
    mlUrl: 'http://127.0.0.1:8000',
    apiKey: 'test-key',
  });

  assert.equal(res.usedRealAI, true);
  assert.equal(res.isRealAI, true);
  assert.equal(res.crop, 'Rice / Paddy');
  assert.equal(res.requestId, 'AGR-REQ-123456');
  assert.equal(res.severity, 'Severity unavailable');
  assert.equal(res.severityStatus, 'Severity unavailable');
  assert.equal(res.localizationStatus, 'Localization unavailable');
  assert.equal(res.affectedAreaPct, null);
});

test('ML model unavailable (503) never falls back to fake Wheat Leaf Rust diagnosis', async () => {
  clearTraceCaches();
  const res = await analyzeDiseaseImage(makeReq(), {
    fetchImpl: async () => ({
      status: 503,
      ok: false,
      json: async () => ({
        request_id: 'AGR-REQ-UNAVAIL',
        error: 'Crop identification weights missing locally.',
        model_version: 'unavailable',
        dataset_version: '1.0.0',
      }),
    }),
  });

  assert.equal(res.unavailable, true);
  assert.equal(res.modelUnavailable, true);
  assert.equal(res.status, 503);
  assert.equal(res.usedRealAI, false);
  assert.equal(res.disease, undefined);
});

test('ML timeout, malformed JSON, and offline failure never impersonate real AI', async () => {
  clearTraceCaches();
  const timeoutRes = await analyzeDiseaseImage(makeReq(), {
    fetchImpl: async () => {
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(timeoutRes.unavailable, true);
  assert.equal(timeoutRes.timeout, true);
  assert.equal(timeoutRes.status, 504);

  const malformedRes = await analyzeDiseaseImage(makeReq(), {
    fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ unexpected: 1 }) }),
  });
  assert.equal(malformedRes.unavailable, true);
  assert.equal(malformedRes.status, 502);

  // Offline without ALLOW_OFFLINE_DEMO_FALLBACK=true withholds diagnosis cleanly
  const prevDemo = process.env.ALLOW_OFFLINE_DEMO_FALLBACK;
  delete process.env.ALLOW_OFFLINE_DEMO_FALLBACK;
  const offlineRes = await analyzeDiseaseImage(makeReq(), {
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.equal(offlineRes.unavailable, true);
  assert.equal(offlineRes.serviceUnavailable, true);
  assert.equal(offlineRes.usedRealAI, false);

  // Offline WITH explicit demo fallback marks Simulated + isRealAI=false
  process.env.ALLOW_OFFLINE_DEMO_FALLBACK = 'true';
  const demoRes = await analyzeDiseaseImage(makeReq(), {
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.equal(demoRes.predictionStatus, 'Simulated');
  assert.equal(demoRes.usedRealAI, false);
  assert.equal(demoRes.isRealAI, false);
  assert.equal(demoRes.severity, 'Severity unavailable');
  if (prevDemo !== undefined) process.env.ALLOW_OFFLINE_DEMO_FALLBACK = prevDemo;
  else delete process.env.ALLOW_OFFLINE_DEMO_FALLBACK;
});

test('Quality rejection (422) and duplicate image caching preserve honest contracts', async () => {
  clearTraceCaches();
  let callCount = 0;
  const rejRes = await analyzeDiseaseImage(makeReq({ userId: 'u-rej' }), {
    fetchImpl: async () => ({
      status: 422,
      ok: false,
      json: async () => ({ error: 'Blurry image', quality_details: { suitable: false, instructions: ['Hold steady'] } }),
    }),
  });
  assert.equal(rejRes.rejected, true);
  assert.equal(rejRes.status, 422);

  // Successful response gets deduplicated on identical image buffer
  const okFetch = async () => {
    callCount++;
    return {
      status: 200,
      ok: true,
      json: async () => ({
        request_id: `REQ-${callCount}`,
        prediction_status: 'Supported prediction',
        crop: 'Tomato',
        predicted_condition: 'Tomato_Early_blight',
        confidence: 0.88,
        quality_details: { suitable: true },
        limitations: [],
      }),
    };
  };
  const first = await analyzeDiseaseImage(makeReq({ userId: 'u-dup' }), { fetchImpl: okFetch });
  const second = await analyzeDiseaseImage(makeReq({ userId: 'u-dup' }), { fetchImpl: okFetch });
  assert.equal(callCount, 1);
  assert.equal(first.deduplicated, false);
  assert.equal(second.deduplicated, true);
  assert.ok(findRecentDuplicatePrediction({ userId: 'u-dup', imageHash: hashImageBuffer(SAMPLE_BUF) }));
});

test('Legacy Keras metadata stays cleanly separated from active ML platform registry', () => {
  const reg = getActiveRegistryMetadata();
  assert.equal(reg.sourceOfTruth, 'agrimate-ml-platform');
  assert.ok(reg.legacyKerasModel);
  assert.equal(reg.legacyKerasModel.deprecatedForIndianCrops, true);
  assert.equal(reg.legacyKerasModel.classesCount, 18);
});

test('Inference queue enforces ownership, overflow, deduplication, timeouts & DB failures', async () => {
  clearQueueForTests();

  let releaseFirst;
  const blocker = new Promise(resolve => {
    releaseFirst = resolve;
  });

  // Occupy concurrency slots + test active job dedupe + overflow
  const j1 = enqueueInferenceJob({
    userId: 'farmer-a',
    dedupeKey: 'farmer-a:hash1',
    maxPending: 2,
    worker: async () => {
      await blocker;
      return { ok: true };
    },
  });
  assert.equal(j1.deduplicatedJob, false);

  const j1Dup = enqueueInferenceJob({
    userId: 'farmer-a',
    dedupeKey: 'farmer-a:hash1',
    maxPending: 2,
    worker: async () => ({ ok: true }),
  });
  assert.equal(j1Dup.deduplicatedJob, true);
  assert.equal(j1Dup.jobId, j1.jobId);

  // Fill concurrency=2 + pending=2 with unique users
  const j2 = enqueueInferenceJob({ userId: 'u2', maxPending: 2, worker: () => blocker });
  const j3 = enqueueInferenceJob({ userId: 'u3', maxPending: 2, worker: () => blocker });
  const j4 = enqueueInferenceJob({ userId: 'u4', maxPending: 2, worker: () => blocker });
  const overflow = enqueueInferenceJob({ userId: 'u5', maxPending: 2, worker: () => blocker });
  assert.equal(overflow.queueFull, true);
  assert.ok(getQueueStatus().maxPending >= 1);

  // Ownership check
  const denied = getInferenceJob(j1.jobId, 'attacker-b');
  assert.equal(denied.found, true);
  assert.equal(denied.forbidden, true);

  releaseFirst();
  await new Promise(r => setTimeout(r, 40));

  // Timeout & simulated DB failure transitions must fail cleanly (never fake success)
  const slowJob = enqueueInferenceJob({
    userId: 'u-timeout',
    timeoutMs: 30,
    worker: () => new Promise(r => setTimeout(() => r({ late: true }), 200)),
  });
  const dbFailJob = enqueueInferenceJob({
    userId: 'u-dbfail',
    worker: async () => {
      throw new Error('MongoNetworkError: connection closed');
    },
  });
  await new Promise(r => setTimeout(r, 90));
  assert.equal(getInferenceJob(slowJob.jobId, 'u-timeout').job.status, 'timed_out');
  const dbJobState = getInferenceJob(dbFailJob.jobId, 'u-dbfail').job;
  assert.equal(dbJobState.status, 'failed');
  assert.match(dbJobState.error, /MongoNetworkError/);
  clearQueueForTests();
});

test('Soil CNN adapter, crop recommender, and fertilizer recommender preserve honest contracts', async () => {
  const soilOk = await analyzeSoilImage(makeReq(), {
    fetchImpl: async url => {
      assert.ok(url.endsWith('/predict/soil'));
      return {
        status: 200,
        ok: true,
        json: async () => ({
          request_id: 'AGR-SOIL-1',
          prediction_status: 'Supported prediction',
          predicted_condition: 'Black_Soil',
          confidence: 0.91,
          model_version: 'soil-classifier-v1',
          quality_details: { suitable: true },
          limitations: [],
        }),
      };
    },
  });
  assert.equal(soilOk.isRealAI, true);
  assert.equal(soilOk.oodRejected, false);
  assert.match(soilOk.texture, /Black/i);

  const soilOod = await analyzeSoilImage(makeReq(), {
    fetchImpl: async () => ({
      status: 200,
      ok: true,
      json: async () => ({
        request_id: 'AGR-SOIL-OOD',
        prediction_status: 'Unknown condition',
        predicted_condition: 'unknown_or_non_soil',
        supported_class_status: 'unsupported',
        confidence: 0.42,
        expert_review_required: true,
      }),
    }),
  });
  assert.equal(soilOod.oodRejected, true);
  assert.equal(soilOod.expertReviewRequired, true);

  const cropRec = await callCropRecommendService(
    { nitrogen: 90, phosphorus: 42, potassium: 43, temperature: 25, humidity: 82, ph: 6.5, rainfall: 220 },
    {
      fetchImpl: async url => {
        assert.ok(url.endsWith('/predict/crop-recommend'));
        return {
          status: 200,
          ok: true,
          json: async () => ({ recommended_crop: 'rice', top_recommendations: [{ crop: 'rice', confidence: 0.99 }] }),
        };
      },
    },
  );
  assert.equal(cropRec.ok, true);
  assert.equal(cropRec.data.recommended_crop, 'rice');

  const fertRec = await callFertilizerRecommendService(
    { temperature: 28, humidity: 65, moisture: 40, soil_type: 'Loamy', crop_type: 'Paddy', nitrogen: 30, potassium: 20, phosphorus: 15 },
    {
      fetchImpl: async url => {
        assert.ok(url.endsWith('/predict/fertilizer'));
        return {
          status: 200,
          ok: true,
          json: async () => ({ recommended_fertilizer: 'DAP', top_recommendations: [{ fertilizer: 'DAP', confidence: 0.96 }] }),
        };
      },
    },
  );
  assert.equal(fertRec.ok, true);
  assert.equal(fertRec.data.recommended_fertilizer, 'DAP');

  const riskRes = await callSeasonalRiskService(
    { crop: 'Rice', state: 'Tamil Nadu', temperature: 27, humidity: 82, rainfall: 12 },
    {
      fetchImpl: async url => {
        assert.ok(url.endsWith('/predict/risk'));
        return {
          status: 200,
          ok: true,
          json: async () => ({ risk_category: 'High', risk_score: 0.85 }),
        };
      },
    },
  );
  assert.equal(riskRes.ok, true);
  assert.equal(riskRes.data.risk_category, 'High');

  const yieldRes = await callYieldPredictService(
    { crop: 'Rice', season: 'Kharif', state: 'Tamil Nadu', area: 500, production: 1200 },
    {
      fetchImpl: async url => {
        assert.ok(url.endsWith('/predict/yield'));
        return {
          status: 200,
          ok: true,
          json: async () => ({ predicted_yield: 2.4, yield_risk_band: 'Low Risk' }),
        };
      },
    },
  );
  assert.equal(yieldRes.ok, true);
  assert.equal(yieldRes.data.predicted_yield, 2.4);

  const reg = getActiveRegistryMetadata();
  assert.ok(Array.isArray(reg.tabularModels));
  assert.equal(reg.soilClassifierActive, true);
});

test('Express routes enforce auth/validation and fail closed without DB hang when FastAPI offline', async () => {
  const prevJwt = process.env.JWT_SECRET;
  const prevMlUrl = process.env.ML_SERVICE_URL;
  process.env.JWT_SECRET = 'test-secret-key-for-router-checks-only';
  process.env.ML_SERVICE_URL = 'http://127.0.0.1:59998';

  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/intelligence', intelligenceRoutes);
  testApp.use('/api/soil', soilRoutes);
  testApp.use('/api/crops', cropRoutes);
  testApp.use('/api/analysis', analysisRoutes);

  const server = await new Promise(resolve => {
    const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    const token = jwt.sign({ id: 'farmer-router-test', role: 'farmer' }, process.env.JWT_SECRET);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    // 1. Unauthenticated request -> 401
    const unauth = await fetch(`${base}/api/intelligence/registry`);
    assert.equal(unauth.status, 401);

    // 2. Authenticated registry endpoint -> 200 with trained models metadata
    const regResp = await fetch(`${base}/api/intelligence/registry`, { headers: authHeaders });
    assert.equal(regResp.status, 200);
    const regData = await regResp.json();
    assert.ok(regData.trainedModelsCount >= 0);

    // 3. Input validation -> 400
    const badFert = await fetch(`${base}/api/soil/fertilizer`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ temperature: 25 }),
    });
    assert.equal(badFert.status, 400);

    const badYield = await fetch(`${base}/api/intelligence/yield-risk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ state: 'Tamil Nadu' }),
    });
    assert.equal(badYield.status, 400);

    // 4. DB disconnected + ML unreachable -> fast 503 (never 10s Mongoose timeout or fake AI)
    const t0 = Date.now();
    const fertDown = await fetch(`${base}/api/soil/fertilizer`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ temperature: 28, humidity: 65, moisture: 40, nitrogen: 30, potassium: 20, phosphorus: 15 }),
    });
    assert.equal(fertDown.status, 503);
    const yieldDown = await fetch(`${base}/api/intelligence/yield-risk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ crop: 'Rice', season: 'Kharif', state: 'Tamil Nadu', area: 10 }),
    });
    assert.equal(yieldDown.status, 503);
    assert.ok(Date.now() - t0 < 5000, 'Expected fast response without MongoDB buffering timeout');

    // 5. Crops recommend with DB offline uses safe rule fallback quickly when numeric NPK missing
    const cropRule = await fetch(`${base}/api/crops/recommend`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ soil: 'Loamy', season: 'Kharif' }),
    });
    assert.equal(cropRule.status, 200);
    const cropJson = await cropRule.json();
    assert.ok(Array.isArray(cropJson.recommendations) && cropJson.recommendations.length > 0);
    assert.equal(cropJson.meta.usedRealAI, false);
    assert.equal(cropJson.meta.persisted, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
    if (prevMlUrl === undefined) delete process.env.ML_SERVICE_URL;
    else process.env.ML_SERVICE_URL = prevMlUrl;
  }
});

test('resolveMlBaseUrl normalizes Render hostport, bare external hosts, and explicit URLs', () => {
  assert.equal(resolveMlBaseUrl('agrimate-ml:10000'), 'http://agrimate-ml:10000');
  assert.equal(resolveMlBaseUrl('agrimate-ml'), 'http://agrimate-ml');
  assert.equal(resolveMlBaseUrl('agrimate-ml.onrender.com/'), 'https://agrimate-ml.onrender.com');
  assert.equal(resolveMlBaseUrl('https://agrimate-ml.onrender.com/'), 'https://agrimate-ml.onrender.com');
});
