/* 
  Local dev:  VITE_API_URL is set but Vite proxy intercepts /api → localhost:5001
  Production: VITE_API_URL=https://agrimates.onrender.com/api (full URL used directly)
*/
const rawApiUrl = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '');

/* For local dev (http://localhost:...) use relative /api so Vite proxy works.
   For production (https://...) normalize to .../api directly. */
const API_BASE = rawApiUrl.startsWith('https://')
  ? (rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl}/api`)
  : '/api';

class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function getToken() {
  return localStorage.getItem('agrimate_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('agrimate_token', token);
  else localStorage.removeItem('agrimate_token');
}

export async function api(path, { method = 'GET', body, formData, auth = true, timeoutMs = 30000 } = {}) {
  const headers = {};

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let payload = body;
  if (body && !formData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs) : null;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: formData || payload,
      signal: controller.signal,
    });
  } catch {
    if (timedOut) {
      throw new ApiError(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s waiting for the backend API server.`,
        504
      );
    }
    throw new ApiError(
      API_BASE === '/api'
        ? 'Cannot reach the backend API server (expected on http://localhost:5001). Start the backend server and try again.'
        : 'Cannot reach the deployed AgriMate backend API server. If Render is waking up from sleep, please retry in a few seconds.',
      0
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback =
      res.status >= 500
        ? (API_BASE === '/api' ? 'Backend API server (port 5001) is not running or unreachable.' : 'Backend API server encountered an error or is temporarily unreachable.')
        : 'Request failed';
    throw new ApiError(data.error || fallback, res.status, data);
  }
  return data;
}

export { ApiError };
