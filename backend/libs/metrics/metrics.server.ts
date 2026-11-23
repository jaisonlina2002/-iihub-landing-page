import { createServer, type Server } from 'node:http';
import type { Registry } from 'prom-client';

export const METRICS_PATH = '/metrics';

/**
 * The internal metrics port, or null when metrics are off.
 *
 * Off by default: development machines and tests keep one listener. Staging
 * sets METRICS_PORT so the scraper on the Docker network can read it. The
 * port is never published on the host and the gateway has no route for it,
 * so it is not part of the public API.
 */
export function metricsPort(env: NodeJS.ProcessEnv = process.env): number | null {
  const raw = (env.METRICS_PORT ?? '').trim();
  if (raw === '') return null;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`METRICS_PORT must be a whole number; got "${env.METRICS_PORT}".`);
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`METRICS_PORT must be between 1 and 65535; got ${port}.`);
  }
  return port;
}

/**
 * The interface the metrics listener binds to. The default keeps the listener
 * reachable from the private Docker network only, where the scraper runs.
 */
export function metricsHost(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.METRICS_HOST ?? '').trim();
  return raw === '' ? '0.0.0.0' : raw;
}

/**
 * A tiny HTTP listener that serves exactly one route, `GET /metrics`.
 *
 * It is deliberately not part of the Nest app: a second listener keeps the
 * metrics route out of the gateway's upstream, out of the session guard and
 * out of the public API surface, whatever the gateway config says.
 */
export function startMetricsServer(
  registry: Registry,
  port: number,
  host = '0.0.0.0',
): Promise<Server> {
  const server = createServer(async (request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    if (path !== METRICS_PATH) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Method not allowed');
      return;
    }

    try {
      const body = await registry.metrics();
      response.writeHead(200, {
        'Content-Type': registry.contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Metrics unavailable');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
