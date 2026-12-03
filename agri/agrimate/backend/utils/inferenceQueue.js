import { randomUUID } from 'node:crypto';

/**
 * Bounded in-memory async inference queue for single-instance AgriMate deployments.
 * LIMITATION: Pending/completed jobs reside in process RAM and are lost on restart.
 */
const MAX_CONCURRENT = Math.max(1, Number(process.env.ML_MAX_CONCURRENT || 2));
const MAX_PENDING = Math.max(1, Number(process.env.ML_MAX_PENDING || 20));
const JOB_TTL_MS = 30 * 60 * 1000;
const DEFAULT_JOB_TIMEOUT_MS = Math.max(1000, Number(process.env.ML_JOB_TIMEOUT_MS || 25000));

const jobs = new Map();
const pendingQueue = [];
const activeDedupeIndex = new Map(); // dedupeKey -> jobId
let activeCount = 0;

const cleanup = setInterval(() => {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs.entries()) {
    if (job.updatedAtMs < cutoff) {
      jobs.delete(id);
      if (job.dedupeKey && activeDedupeIndex.get(job.dedupeKey) === id) {
        activeDedupeIndex.delete(job.dedupeKey);
      }
    }
  }
}, 5 * 60 * 1000);
cleanup.unref?.();

async function drain() {
  while (activeCount < MAX_CONCURRENT && pendingQueue.length > 0) {
    const task = pendingQueue.shift();
    const job = jobs.get(task.jobId);
    if (!job) continue;

    activeCount++;
    job.status = 'processing';
    job.startedAt = new Date().toISOString();
    job.updatedAtMs = Date.now();

    let timer;
    const timeoutPromise = new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Inference job timed out after ${task.timeoutMs}ms`)), task.timeoutMs);
      timer.unref?.();
    });

    Promise.race([task.worker(), timeoutPromise])
      .then(result => {
        if (result?.rejected) {
          job.status = 'rejected';
        } else if (result?.modelUnavailable || result?.serviceUnavailable || result?.timeout) {
          job.status = 'unavailable';
        } else {
          job.status = 'completed';
        }
        job.result = result;
        job.completedAt = new Date().toISOString();
        job.updatedAtMs = Date.now();
      })
      .catch(err => {
        job.status = err?.message?.includes('timed out') ? 'timed_out' : 'failed';
        job.error = err?.message || 'Inference job failed';
        job.completedAt = new Date().toISOString();
        job.updatedAtMs = Date.now();
      })
      .finally(() => {
        clearTimeout(timer);
        if (job.dedupeKey && activeDedupeIndex.get(job.dedupeKey) === job.jobId) {
          activeDedupeIndex.delete(job.dedupeKey);
        }
        activeCount--;
        drain();
      });
  }
}

export function enqueueInferenceJob({
  userId,
  worker,
  dedupeKey = '',
  maxPending = MAX_PENDING,
  timeoutMs = DEFAULT_JOB_TIMEOUT_MS,
}) {
  if (dedupeKey && activeDedupeIndex.has(dedupeKey)) {
    const existingId = activeDedupeIndex.get(dedupeKey);
    const existing = jobs.get(existingId);
    if (existing && (existing.status === 'queued' || existing.status === 'processing')) {
      return {
        jobId: existing.jobId,
        status: existing.status,
        deduplicatedJob: true,
        queuePosition: pendingQueue.findIndex(item => item.jobId === existing.jobId) + 1,
        maxConcurrent: MAX_CONCURRENT,
      };
    }
  }

  if (pendingQueue.length >= maxPending) {
    return {
      queueFull: true,
      maxPending,
      pendingCount: pendingQueue.length,
      error: `Inference queue is at capacity (${maxPending} pending jobs). Try again shortly.`,
    };
  }

  const jobId = randomUUID();
  const nowIso = new Date().toISOString();
  const job = {
    jobId,
    userId: String(userId),
    dedupeKey: dedupeKey || null,
    status: 'queued',
    createdAt: nowIso,
    startedAt: null,
    completedAt: null,
    updatedAtMs: Date.now(),
    result: null,
    error: null,
  };
  jobs.set(jobId, job);
  if (dedupeKey) activeDedupeIndex.set(dedupeKey, jobId);
  pendingQueue.push({ jobId, worker, timeoutMs });
  const queuePosition = pendingQueue.length;
  drain();

  return {
    jobId,
    status: job.status,
    deduplicatedJob: false,
    queuePosition,
    maxConcurrent: MAX_CONCURRENT,
  };
}

export function getInferenceJob(jobId, userId) {
  const job = jobs.get(jobId);
  if (!job) return { found: false };
  if (job.userId !== String(userId)) return { found: true, forbidden: true };
  return {
    found: true,
    forbidden: false,
    job: {
      jobId: job.jobId,
      status: job.status,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      result: job.result,
      error: job.error,
    },
  };
}

export function getQueueStatus() {
  return {
    activeCount,
    pendingCount: pendingQueue.length,
    maxConcurrent: MAX_CONCURRENT,
    maxPending: MAX_PENDING,
    trackedJobs: jobs.size,
    persistentAcrossRestarts: false,
  };
}

export function clearQueueForTests() {
  jobs.clear();
  pendingQueue.length = 0;
  activeDedupeIndex.clear();
  activeCount = 0;
}
