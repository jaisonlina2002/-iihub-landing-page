import { ApiError, apiClient, getErrorMessage } from '@/shared/api-client/client';
import { GENERIC_MESSAGE } from '@shared/api/user-message';
import {
  POST_DETAIL_PILOT_QUERY,
  type GraphqlPostDetail,
  type PostDetailPilotVariables,
} from '@shared/api/graphql-types';

import type { DetailState } from './engagement';
import { parsePost } from '@/features/feed/api/feed';

export { POST_DETAIL_PILOT_QUERY };

export async function fetchPostDetailGraphql(postId: string): Promise<DetailState> {
  try {
    const variables: PostDetailPilotVariables = { id: postId };
    const { data } = await apiClient.post<{
      data?: { post?: GraphqlPostDetail | null };
      errors?: Array<{ message?: string; extensions?: { code?: string } }>;
    }>('/api/graphql', {
      operationName: 'PostDetailPilot',
      query: POST_DETAIL_PILOT_QUERY,
      variables,
    });

    const gqlPost = data?.data?.post;
    if (!gqlPost) {
      const msg = data?.errors?.[0]?.message ?? '';
      if (/not found/i.test(msg)) return { status: 'missing' };
      return { status: 'error', message: msg || 'This post could not be read.' };
    }

    let parsedDetails: Record<string, unknown> = {};
    try {
      parsedDetails = JSON.parse(gqlPost.detailsJson) as Record<string, unknown>;
    } catch {
      parsedDetails = {};
    }

    const post = parsePost({
      ...gqlPost,
      details: parsedDetails,
      excerpt: gqlPost.body ?? null,
      images: gqlPost.images.map((img) => ({
        ...img,
        urls: Object.fromEntries(img.urls.map((u) => [u.width, u.url])),
      })),
    });
    if (!post) return { status: 'error', message: 'This post could not be read.' };

    return {
      status: 'ready',
      post: {
        ...post,
        body: gqlPost.body,
        attachments: gqlPost.attachments.map((a) => ({
          id: a.id,
          fileName: a.fileName,
          contentType: a.contentType,
          sizeBytes: a.sizeBytes,
          clean: a.scanStatus === 'clean',
          access: a.access === 'on_request' ? 'on_request' : 'open',
        })),
      },
    };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: 'expired' };
      if (error.status === 404 || error.status === 400) return { status: 'missing' };
      return { status: 'error', message: getErrorMessage(error) };
    }
    return { status: 'error', message: GENERIC_MESSAGE };
  }
}
