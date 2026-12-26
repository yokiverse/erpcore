import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  PAGE_SIZE,
  cleanFilterParams,
  fetchPaginatedEndpoint,
} from './queryClient.js';

/**
 * Debounce rapid search input changes so filtering queries the full MySQL table
 * accurately without firing a request on every single keystroke.
 */
export function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function defaultGetItemId(item) {
  if (!item || typeof item !== 'object') return String(item);
  return (
    item.doc_no ||
    item.item_code ||
    item.customer_code ||
    item.supplier_code ||
    item.employee_code ||
    item.bank_code ||
    item.account_code ||
    String(item.id ?? '')
  );
}

/**
 * Shared TanStack Query infinite-scroll list hook.
 *
 * - Loads strictly 25 rows initially (`limit=25, offset=0`).
 * - Automatically fetches the next 25 rows when `sentinelRef` scrolls into view.
 * - Filters (`params`) are part of the queryKey, so changing any filter queries
 *   the FULL backend database from offset 0 with exact total counts.
 * - Deduplicates rows across pages so concurrent inserts never create duplicates.
 * - Lazy by design: pass `enabled: false` to defer fetching until a tab is opened.
 */
export function useInfiniteList({
  queryKey,
  endpoint,
  params = {},
  pageSize = PAGE_SIZE,
  enabled = true,
  getItemId = defaultGetItemId,
  staleTime = 60_000,
}) {
  const queryClient = useQueryClient();
  const baseKey = useMemo(
    () => (Array.isArray(queryKey) ? queryKey : [queryKey]),
    [queryKey]
  );
  const canonicalParams = useMemo(() => cleanFilterParams(params), [params]);
  const fullKey = useMemo(
    () => [...baseKey, canonicalParams, pageSize],
    [baseKey, canonicalParams, pageSize]
  );

  const query = useInfiniteQuery({
    queryKey: fullKey,
    initialPageParam: 0,
    enabled,
    staleTime,
    queryFn: ({ pageParam = 0 }) =>
      fetchPaginatedEndpoint(endpoint, {
        params: canonicalParams,
        limit: pageSize,
        offset: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage?.has_more && lastPage?.next_offset !== null
        ? lastPage.next_offset
        : undefined,
  });

  // Flatten and deduplicate pages while preserving backend sort order
  const items = useMemo(() => {
    const pages = query.data?.pages || [];
    const seen = new Set();
    const flat = [];
    for (const page of pages) {
      for (const row of page?.results || []) {
        const id = getItemId(row);
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        flat.push(row);
      }
    }
    return flat;
  }, [query.data, getItemId]);

  const firstPage = query.data?.pages?.[0] || null;
  const lastPage =
    query.data?.pages?.length > 0
      ? query.data.pages[query.data.pages.length - 1]
      : null;
  const total = typeof lastPage?.total === 'number' ? lastPage.total : items.length;
  const hasMore = Boolean(query.hasNextPage);

  // Automatic IntersectionObserver infinite scroll (NO pagination buttons)
  const sentinelRef = useRef(null);
  const { isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !enabled || !hasMore || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { root: null, rootMargin: '260px 0px', threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, hasMore, isFetchingNextPage, fetchNextPage, items.length]);

  const invalidate = useCallback(
    () => queryClient.invalidateQueries({ queryKey: baseKey }),
    [queryClient, baseKey]
  );

  const patchItem = useCallback(
    (itemId, updater) => {
      queryClient.setQueriesData({ queryKey: baseKey }, (oldData) => {
        if (!oldData?.pages) return oldData;
        return {
          ...oldData,
          pages: oldData.pages.map((page) => ({
            ...page,
            results: (page.results || []).map((row) =>
              getItemId(row) === itemId ? { ...row, ...(typeof updater === 'function' ? updater(row) : updater) } : row
            ),
          })),
        };
      });
    },
    [queryClient, baseKey, getItemId]
  );

  return {
    items,
    total,
    loadedCount: items.length,
    hasMore,
    firstPage,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    isError: query.isError,
    error: query.error?.message || '',
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    invalidate,
    patchItem,
    sentinelRef,
  };
}
