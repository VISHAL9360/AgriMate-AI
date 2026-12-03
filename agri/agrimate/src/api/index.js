import { api } from './client.js';

export const authApi = {
  signup:        (data) => api('/auth/signup',  { method: 'POST', body: data, auth: false }),
  signin:        (data) => api('/auth/signin',  { method: 'POST', body: data, auth: false }),
  me:            ()     => api('/auth/me'),
  updateProfile: (data) => api('/auth/profile', { method: 'PUT', body: data }),
};

export const aiApi = {
  chat: (message, lang = 'en') => api('/ai/chat', { method: 'POST', body: { message, lang } }),
};

export const chatApi = {
  send:       (message, sessionId, lang = 'en') => api('/chat/message', { method: 'POST', body: { message, sessionId, lang } }),
  sessions:   ()          => api('/chat/sessions'),
  getSession: (sessionId) => api(`/chat/session/${sessionId}`),
};

export const analysisApi = {
  disease: async (fileOrDataUrl, { skipQuality = false } = {}) => {
    const qs = skipQuality ? '?skipQuality=true' : '';
    const formData = new FormData();
    if (fileOrDataUrl instanceof File) {
      formData.append('image', fileOrDataUrl);
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const blob = await (await fetch(fileOrDataUrl)).blob();
      formData.append('image', blob, 'capture.jpg');
    } else {
      return api(`/analysis/disease${qs}`, { method: 'POST', body: { image: fileOrDataUrl, skipQuality } });
    }
    return api(`/analysis/disease${qs}`, { method: 'POST', formData });
  },
  soil: async (fileOrDataUrl) => {
    const formData = new FormData();
    if (fileOrDataUrl instanceof File) {
      formData.append('image', fileOrDataUrl);
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const blob = await (await fetch(fileOrDataUrl)).blob();
      formData.append('image', blob, 'soil.jpg');
    } else {
      return api('/analysis/soil', { method: 'POST', body: { image: fileOrDataUrl } });
    }
    return api('/analysis/soil', { method: 'POST', formData });
  },
  history: () => api('/analysis/history'),
};

export const diseaseApi = {
  seasonalRisk: (params = {}) => api('/disease/seasonal-risk', { method: 'POST', body: params }),
  jobStatus:    (jobId)       => api(`/disease/jobs/${encodeURIComponent(jobId)}`),
};

export const intelligenceApi = {
  getContext:     ()     => api('/intelligence/context'),
  updateContext:  (data) => api('/intelligence/context', { method: 'PUT', body: data }),
  analyze:        async ({ fileOrDataUrl, ...fields } = {}) => {
    const formData = new FormData();
    Object.entries(fields).forEach(([k, v]) => {
      if (v !== undefined && v !== null) formData.append(k, String(v));
    });
    if (fileOrDataUrl instanceof File) {
      formData.append('image', fileOrDataUrl);
    } else if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const blob = await (await fetch(fileOrDataUrl)).blob();
      formData.append('image', blob, 'capture.jpg');
    } else {
      return api('/intelligence/analyze', { method: 'POST', body: fields });
    }
    return api('/intelligence/analyze', { method: 'POST', formData });
  },
  recommendations: ()                  => api('/intelligence/recommendations'),
  submitFeedback:  (id, data)          => api(`/intelligence/recommendations/${encodeURIComponent(id)}/feedback`, { method: 'POST', body: data }),
  providerHealth:  ()                  => api('/intelligence/health/providers'),
  registry:        ()                  => api('/intelligence/registry'),
  traces:          ()                  => api('/intelligence/traces'),
};

export const farmApi = {
  seeds:     (data) => api('/farm/seeds',     { method: 'POST', body: data }),
  profit:    (data) => api('/farm/profit',    { method: 'POST', body: data }),
  dashboard: ()     => api('/farm/dashboard'),
};

export const weatherApi = {
  forecast: () => api('/weather/forecast'),
};

export const marketApi = {
  prices:     ()     => api('/market/prices'),
  cropDetail: (crop) => api(`/market/prices/${encodeURIComponent(crop)}`),
  save:       (data) => api('/market/save', { method: 'POST', body: data }),
};

export const notificationsApi = {
  list:    (params = '') => api(`/notifications${params ? `?${params}` : ''}`),
  count:   ()            => api('/notifications/count'),
  read:    (id)          => api(`/notifications/${id}/read`, { method: 'PATCH' }),
  readAll: ()            => api('/notifications/read-all', { method: 'PATCH' }),
};
