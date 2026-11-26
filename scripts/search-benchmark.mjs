#!/usr/bin/env node
/**
 * Search benchmark runner. Run only against a separate benchmark environment.
 * Required env: BENCHMARK_BASE_URL (e.g. http://localhost:4000)
 * Optional: BENCHMARK_TOKEN, BENCHMARK_REQUESTS=200, BENCHMARK_CONCURRENCY=10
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
const token = process.env.BENCHMARK_TOKEN;
const headers = token ? { Authorization: `Bearer ${token}` } : {};

const targets = [
  { name: 'suggest', url: '/api/search/suggest?q=person' },
  { name: 'people', url: '/api/search?kind=people&q=person&limit=20' },
  { name: 'posts', url: '/api/search?kind=posts&q=benchmark&limit=20' },
  { name: 'orgs', url: '/api/search?kind=orgs&q=org&limit=20' },
];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function runTarget(target) {
  const latencies = [];
  let errors = 0;
  let zero = 0;
  let i = 0;
  async function worker() {
    while (i < requests) {
      i++;
      const start = performance.now();
      try {
        const res = await fetch(new URL(target.url, base), { headers });
        const ms = performance.now() - start;
        if (!res.ok) { errors++; latencies.push(ms); continue; }
        const body = await res.json();
        latencies.push(ms);
        const items = body.items ?? body.people ?? [];
        const total = Array.isArray(items) ? items.length : ((body.people?.length || 0) + (body.posts?.length || 0) + (body.orgs?.length || 0));
        if (total === 0) zero++;
      } catch {
        errors++;
        latencies.push(performance.now() - start);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return {
    name: target.name,
    requests,
    errors,
    zero,
    p50: percentile(latencies, 50).toFixed(1),
    p95: percentile(latencies, 95).toFixed(1),
    p99: percentile(latencies, 99).toFixed(1),
  };
}

for (const target of targets) {
  const result = await runTarget(target);
  console.log(JSON.stringify(result));
}