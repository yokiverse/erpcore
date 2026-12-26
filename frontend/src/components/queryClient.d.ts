import type { QueryClient } from '@tanstack/react-query';

export const PAGE_SIZE: number;
export const queryClient: QueryClient;
export function cleanFilterParams(params?: Record<string, unknown>): Record<string, unknown>;
export function fetchPaginatedEndpoint(
  endpoint: string,
  options?: { params?: Record<string, unknown>; limit?: number; offset?: number }
): Promise<Record<string, unknown>>;
export function invalidateListPrefix(prefix: string | unknown[]): Promise<void>;
