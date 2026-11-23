import { apiClient } from '@/shared/api-client/client';

/**
 * Another signed-in person's cover, only when their profile is public.
 * The server answers `{ coverUrl }`; anything else (missing, private) answers
 * `{ coverUrl: null }` - never the row's existence.
 */
export async function fetchPublicCover(userId: string): Promise<string | null> {
  try {
    const { data } = await apiClient.get<{ coverUrl: string | null }>(`/api/profile/users/${userId}/cover`);
    return data?.coverUrl ?? null;
  } catch {
    return null;
  }
}
