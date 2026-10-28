import { apiClient } from './client';
import type { CreditPreFlight, PostCatalog } from './posts.types';

/**
 * PST-02 endpoints (docs/M2-5-PST-02-api-contract.md).
 * Neither endpoint takes parameters — a query string is rejected with 400 —
 * so we deliberately pass none. The session rides on httpOnly cookies that
 * `apiClient` already sends via withCredentials.
 */

export async function fetchPostCatalog(): Promise<PostCatalog> {
  const { data } = await apiClient.get<PostCatalog>('/api/posts/types');
  return data;
}

export async function fetchCreditPreFlight(): Promise<CreditPreFlight> {
  const { data } = await apiClient.get<CreditPreFlight>(
    '/api/posts/credits/pre-flight',
  );
  return data;
}