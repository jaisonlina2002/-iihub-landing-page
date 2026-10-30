import { apiClient } from './client';
import { normalizeApiError } from './api-error';
import type { CreditPreFlight, PostCatalog } from './posts.types';

/**
 * PST-02 endpoints (docs/M2-5-PST-02-api-contract.md).
 * Neither endpoint takes parameters — a query string is rejected with 400 —
 * so we deliberately pass none. The session rides on httpOnly cookies that
 * `apiClient` already sends via withCredentials. Failures are re-wrapped so
 * the screens show the server's message, not axios internals.
 */

export async function fetchPostCatalog(): Promise<PostCatalog> {
  try {
    const { data } = await apiClient.get<PostCatalog>('/api/posts/types');
    return data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function fetchCreditPreFlight(): Promise<CreditPreFlight> {
  try {
    const { data } = await apiClient.get<CreditPreFlight>(
      '/api/posts/credits/pre-flight',
    );
    return data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}