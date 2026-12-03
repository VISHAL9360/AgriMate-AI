import assert from 'node:assert/strict';
import test from 'node:test';

import { analyzeDiseaseImage, mapTFResult } from '../utils/diseaseMl.js';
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
