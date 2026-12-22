import api from './apiClient.js';

function extractError(err, fallback) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Ensure Django and MySQL are running.';
  }
  return err?.message || fallback || 'Failed to load activity logs.';
}

export async function fetchActivityLogs(params = {}) {
  try {
    const clean = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'All') {
        clean[k] = v;
      }
    }
    const res = await api.get('/activity-log/', { params: clean });
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

export async function fetchActivityLogSummary() {
  try {
    const res = await api.get('/activity-log/summary/');
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function fetchActivityLogDetail(id) {
  try {
    const res = await api.get(`/activity-log/${id}/`);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}
