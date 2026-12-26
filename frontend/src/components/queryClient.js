import { QueryClient } from '@tanstack/react-query';
import apiClient from './apiClient.js';

export const PAGE_SIZE = 25;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000, // 1 min cache: instant tab switching with zero redundant blasts
      gcTime: 10 * 60_000, // Keep visited tabs warm for 10 min
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function extractApiError(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Please check that the backend service is running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

/**
 * Strip empty / 'All' filter keys so query cache keys and URL params stay canonical.
 */
export function cleanFilterParams(params = {}) {
  const out = {};
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    const s = String(v).trim();
    if (!s || s === 'All') return;
    out[k] = v;
  });
  return out;
}

/**
 * Fetch a single paginated slice from any ERP list endpoint.
 * Default limit is strictly 25 rows.
 */
export async function fetchPaginatedEndpoint(
  endpoint,
  { params = {}, limit = PAGE_SIZE, offset = 0 } = {}
) {
  try {
    const clean = cleanFilterParams(params);
    const res = await apiClient.get(endpoint, {
      params: { ...clean, limit, offset },
    });
    const d = res.data || {};
    const results = Array.isArray(d.results) ? d.results : [];
    const total = typeof d.total === 'number' ? d.total : offset + results.length;
    const hasMore =
      typeof d.has_more === 'boolean' ? d.has_more : offset + results.length < total;
    const nextOffset =
      typeof d.next_offset === 'number'
        ? d.next_offset
        : hasMore
          ? offset + results.length
          : null;
    return {
      ...d,
      results,
      total,
      limit: d.limit ?? limit,
      offset: d.offset ?? offset,
      has_more: hasMore,
      next_offset: nextOffset,
    };
  } catch (err) {
    throw new Error(extractApiError(err));
  }
}

export function invalidateListPrefix(prefix) {
  return queryClient.invalidateQueries({ queryKey: Array.isArray(prefix) ? prefix : [prefix] });
}
