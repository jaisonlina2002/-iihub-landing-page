import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { metricsHost, metricsPort, startMetricsServer } from './metrics.server';
import { SearchMetricsService } from './search-metrics.service';

describe('metrics settings', () => {
  it('is off unless a port is configured', () => {
    expect(metricsPort({})).toBeNull();
    expect(metricsPort({ METRICS_PORT: '  ' })).toBeNull();
    expect(metricsPort({ METRICS_PORT: '9464' })).toBe(9464);
  });

  it('refuses a port that is not a real port', () => {
    expect(() => metricsPort({ METRICS_PORT: 'metrics' })).toThrow(/whole number/);
    expect(() => metricsPort({ METRICS_PORT: '0' })).toThrow(/between 1 and 65535/);
    expect(() => metricsPort({ METRICS_PORT: '70000' })).toThrow(/between 1 and 65535/);
  });

  it('binds every interface by default, or the one configured', () => {
    expect(metricsHost({})).toBe('0.0.0.0');
    expect(metricsHost({ METRICS_HOST: '127.0.0.1' })).toBe('127.0.0.1');
  });
});

describe('startMetricsServer', () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    const metrics = new SearchMetricsService();
    metrics.observe('suggest', 'ok', 0.012);
    server = await startMetricsServer(metrics.registry, 0, '127.0.0.1');
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('serves the registry on /metrics', async () => {
    const response = await fetch(`${baseUrl}/metrics`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    const body = await response.text();
    expect(body).toContain('i2hub_search_requests_total{kind="suggest",outcome="ok"} 1');
    expect(body).toContain('i2hub_search_duration_seconds_bucket');
  });

  it('is not a second API: other paths are not routed and writes are refused', async () => {
    const api = await fetch(`${baseUrl}/api/search?q=priya`);
    expect(api.status).toBe(404);

    const write = await fetch(`${baseUrl}/metrics`, { method: 'POST' });
    expect(write.status).toBe(405);
    expect(write.headers.get('allow')).toBe('GET, HEAD');
  });
});
