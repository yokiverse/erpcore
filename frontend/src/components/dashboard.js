import api from './apiClient.js';

export async function fetchOwnerDashboard(params = {}) {
  try {
    const clean = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        clean[k] = v;
      }
    }
    const res = await api.get('/dashboard/owner/', { params: clean });
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    const msg =
      err?.response?.data?.error ||
      (err?.code === 'ERR_NETWORK'
        ? 'Cannot reach the server. Ensure Django and MySQL are running.'
        : err?.message || 'Failed to load owner dashboard.');
    return { ok: false, data: null, error: msg };
  }
}
