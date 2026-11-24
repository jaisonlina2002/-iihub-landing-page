import { NextResponse } from 'next/server';
import { checkHealth } from '@/shared/api-client/health';
import { createApiClient } from '@/shared/api-client/client';

/**
 * Force dynamic rendering: a route handler with no dynamic input would
 * otherwise be statically optimised and cache its first answer forever.
 */
export const dynamic = 'force-dynamic';

/**
 * Server-only base URL. `API_URL` lets a container reach the backend by its
 * Compose service name (`http://core:4000`), while the public
 * `NEXT_PUBLIC_API_URL` (`http://localhost:4000`) remains the browser-facing
 * value. Falls back to `http://localhost:4000` when neither is set.
 */
const SERVER_API_URL = (
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000'
).replace(/\/+$/, '');

/**
 * `GET /api/health` — proxies the backend health endpoint on behalf of the
 * browser.
 *
 * Calling the backend through Next.js keeps the request same-origin, which
 * sidesteps CORS entirely and works whether the page runs in the browser or
 * during a server render.
 */
export async function GET() {
  const client = createApiClient({ baseURL: SERVER_API_URL });
  const result = await checkHealth(client);

  return NextResponse.json(
    {
      ...result,
      via: 'next-proxy',
      target: SERVER_API_URL,
      checkedAt: new Date().toISOString(),
    },
    {
      status: result.ok ? 200 : 502,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
