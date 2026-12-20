import type React from 'react';

export interface AppRoute {
  path: string;
  name: string;
  component: React.ComponentType<any>;
}

export const routes: AppRoute[];
export function normalizePath(pathname?: string): string;
export function matchRoute(pathname?: string): AppRoute | null;
export function navigate(path: string): void;
export default routes;
