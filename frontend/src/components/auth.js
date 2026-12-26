import apiClient, { getStoredToken, setStoredToken } from './apiClient.js';

function extractError(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Please check that the backend service is running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

export { getStoredToken, setStoredToken };

export async function signupCompany({ companyName, fullName, email, password, currency = 'INR' }) {
  try {
    const res = await apiClient.post('/auth/signup/', {
      company_name: companyName,
      full_name: fullName,
      email,
      password,
      currency,
    });
    if (res.data?.token) {
      setStoredToken(res.data.token);
    }
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function loginUser({ email, password }) {
  try {
    const res = await apiClient.post('/auth/login/', { email, password });
    if (res.data?.token) {
      setStoredToken(res.data.token);
    }
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function logoutUser() {
  try {
    if (getStoredToken()) {
      await apiClient.post('/auth/logout/');
    }
  } catch {
    // Always clear local session even if server call fails
  } finally {
    setStoredToken('');
  }
  return { ok: true };
}

export async function fetchMe() {
  if (!getStoredToken()) {
    return { ok: false, data: null, error: null };
  }
  try {
    const res = await apiClient.get('/auth/me/');
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    setStoredToken('');
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function fetchCompanyUsers() {
  try {
    const res = await apiClient.get('/company/users/');
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

export async function createCompanyUser({ fullName, email, password, role = 'User', preset = '' }) {
  try {
    const payload = {
      full_name: fullName,
      email,
      password,
      role,
    };
    if (preset) payload.preset = preset;
    const res = await apiClient.post('/company/users/', payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}
