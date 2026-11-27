#!/usr/bin/env node
/**
 * PostgreSQL-only search benchmark runner. Run ONLY against an isolated benchmark DB/server.
 * Required env: BENCHMARK_BASE_URL (e.g. http://localhost:4000)
 * Optional: BENCHMARK_TOKEN, BENCHMARK_REQUESTS=200, BENCHMARK_CONCURRENCY=10,
 *           BENCHMARK_MODE=warm|cold, BENCHMARK_SCALE=100k/1M/10k
 */
const base = process.env.BENCHMARK_BASE_URL;
if (!base) {
  console.error('BENCHMARK_BASE_URL is required');
  process.exit(1);
}
const lower = base.toLowerCase();
if (lower.includes('staging') || lower.includes('i2hub.com') || lower.includes('production')) {
  console.error('Refusing to run benchmark against staging/production URL');
  process.exit(1);
}

const requests = Number(process.env.BENCHMARK_REQUESTS || 200);
const concurrency = Number(process.env.BENCHMARK_CONCURRENCY || 10);
const mode = process.env.BENCHMARK_MODE === 'cold' ? 'cold' : 'warm';
const scale = process.env.BENCHMARK_SCALE || '100k/1M/10k';
const token = process.env.BENCHMARK_TOKEN;
const headers = token ? { Authorization: `Bearer ${token}` } : {};

const targets = [
  { name: 'suggest', path: '/api/search/suggest', q: 'person', p95Budget: 100, p99Budget: 250 },
  { name: 'people', path: '/api/search', kind: 'people', q: 'person', p95Budget: 250, p99Budget: 600 },
  { name: 'posts', path: '/api/search', kind: 'posts', q: 'benchmark', p95Budget: 250, p99Budget: 600 },
  { name: 'orgs', path: '/api/search', kind: 'orgs', q: 'org', p95Budget: 250, p99Budget: 600 },
];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function buildUrl(target, idx) {
  const q = mode === 'cold' ? `${target.q} ${idx}` : target.q;
  const params = new URLSearchParams({ q });
  if (target.kind) {
    params.set('kind', target.kind);
    params.set('limit', '20');
  }
  return `${target.path}?${params.toString()}`;
}

async function runTarget(target) {
  const latencies = [];
  let errors = 0;
  let zero = 0;
  let i = 0;
  async function worker() {
    while (i < requests) {
      const reqIdx = i++;
      const start = performance.now();
      try {
        const res = await fetch(new URL(buildUrl(target, reqIdx), base), { headers });
        const ms = performance.now() - start;
        if (!res.ok) {
          errors++;
          latencies.push(ms);
          continue;
        }
        const body = await res.json();
        latencies.push(ms);
        const items = body.items ?? body.people ?? [];
        const total = Array.isArray(items)
          ? items.length
          : (body.people?.length || 0) + (body.orgs?.length || 0) + (body.posts?.length || 0);
        if (total === 0) zero++;
      } catch {
        errors++;
        latencies.push(performance.now() - start);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const errorRate = (errors / requests) * 100;
  const pass = p95 < target.p95Budget && p99 < target.p99Budget && errorRate < 0.1;
  return {
    scale,
    mode,
    name: target.name,
    requests,
    errors,
    errorRate: `${errorRate.toFixed(2)}%`,
    zero,
    p50: Number(p50.toFixed(1)),
    p95: Number(p95.toFixed(1)),
    p99: Number(p99.toFixed(1)),
    status: pass ? 'PASS' : 'FAIL',
  };
}

for (const target of targets) {
  const result = await runTarget(target);
  console.log(JSON.stringify(result));
}
