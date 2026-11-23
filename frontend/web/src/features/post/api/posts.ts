import { apiClient } from '../../../shared/api-client/client';
import { normalizeApiError } from '../../../shared/api-client/api-error';
import type { CreditCheckResponse, PostCatalog } from '@shared/types/posts';

/**
 * PST-02 endpoints (docs/api/M2-5-PST-02-api-contract.md).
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

export async function fetchCreditCheck(): Promise<CreditCheckResponse> {
  try {
    const { data } = await apiClient.get<CreditCheckResponse>(
      '/api/posts/credits/check',
    );
    return data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}