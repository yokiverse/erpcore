import axios from 'axios';

export const API_BASE = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8000/api';
export const AUTH_TOKEN_KEY = 'erp_core_auth_token';

export function getStoredToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing, etc.)
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url || '');
    const isAuthAttempt = reqUrl.includes('/auth/login/') || reqUrl.includes('/auth/signup/');
    if (status === 401 && !isAuthAttempt) {
      setStoredToken('');
      window.dispatchEvent(new CustomEvent('erp-auth-unauthorized'));
    }
    return Promise.reject(error);
  }
);

export default apiClient;
