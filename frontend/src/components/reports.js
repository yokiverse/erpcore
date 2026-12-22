import api from './apiClient.js';

function extractError(err, fallback) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Ensure Django and MySQL are running.';
  }
  return err?.message || fallback || 'Failed to load report.';
}

export async function fetchReportsCatalog() {
  try {
    const res = await api.get('/reports/catalog/');
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err, 'Failed to load report catalog.') };
  }
}

export async function runReport(reportId, params = {}) {
  try {
    const clean = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        clean[k] = v;
      }
    }
    const res = await api.get(`/reports/${encodeURIComponent(reportId)}/`, { params: clean });
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err, 'Failed to generate report.') };
  }
}
