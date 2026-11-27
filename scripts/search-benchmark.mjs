#!/usr/bin/env node
/**
 * PostgreSQL-only search benchmark runner. Run ONLY against an isolated benchmark DB/server.
 * Required env: BENCHMARK_BASE_URL (e.g. http://127.0.0.1:4100)
 * Optional: BENCHMARK_TOKENS_JSON (JSON map of principal -> Bearer token),
 *           BENCHMARK_REQUESTS=100, BENCHMARK_CONCURRENCY=10,
 *           BENCHMARK_MODE=warm|uncached, BENCHMARK_SCALE=100k/1M/10k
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

const requests = Number(process.env.BENCHMARK_REQUESTS || 100);
const concurrency = Number(process.env.BENCHMARK_CONCURRENCY || 10);
const mode = process.env.BENCHMARK_MODE === 'uncached' ? 'uncached' : 'warm';
const scale = process.env.BENCHMARK_SCALE || '100k/1M/10k';

let tokenMap = {};
if (process.env.BENCHMARK_TOKENS_JSON) {
  tokenMap = JSON.parse(process.env.BENCHMARK_TOKENS_JSON);
} else if (process.env.BENCHMARK_TOKEN) {
  tokenMap = { adult: process.env.BENCHMARK_TOKEN };
}

const principals = [
  { name: 'adult', token: tokenMap.adult || null },
  { name: 'minor', token: tokenMap.minor || null },
  { name: 'org_manager', token: tokenMap.org_manager || null },
  { name: 'signed_out', token: null },
].filter((p) => p.name === 'signed_out' || p.token);

const termSets = {
  suggest: ['person', '999999', 'José', 'buil'],
  people: ['person', 'person99999', 'José', 'buil'],
  people_filtered: ['person', 'person1', 'José', 'buil'],
  posts: ['benchmark', '999999', 'José', 'buil'],
  orgs: ['org', 'org4999', 'José', 'buil'],
  paging_page3: ['benchmark', 'person', 'José', 'buil'],
};

const targets = [
  { name: 'suggest', path: '/api/search/suggest', p95Budget: 100, p99Budget: 250 },
  { name: 'people', path: '/api/search', kind: 'people', p95Budget: 250, p99Budget: 600 },
  {
    name: 'people_filtered',
    path: '/api/search',
    kind: 'people',
    extraParams: { school: 'Institution 1', org: 'Org 1', city: 'Bengaluru' },
    p95Budget: 250,
    p99Budget: 600,
  },
  { name: 'posts', path: '/api/search', kind: 'posts', p95Budget: 250, p99Budget: 600 },
  { name: 'orgs', path: '/api/search', kind: 'orgs', p95Budget: 250, p99Budget: 600 },
  { name: 'paging_page3', path: '/api/search', kind: 'posts', pageTo: 3, p95Budget: 250, p99Budget: 600 },
];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function buildUrl(target, idx, cursor) {
  const terms = termSets[target.name] || ['benchmark'];
  const baseTerm = terms[idx % terms.length];
  const q = mode === 'uncached' ? `${baseTerm} ${idx}` : baseTerm;
  const params = new URLSearchParams({ q });
  if (target.kind) {
    params.set('kind', target.kind);
    params.set('limit', '20');
  }
  if (target.extraParams) {
    for (const [k, v] of Object.entries(target.extraParams)) {
      params.set(k, v);
    }
  }
  if (cursor) {
    params.set('cursor', cursor);
  }
  return `${target.path}?${params.toString()}`;
}

async function fetchPage(url, headers) {
  const start = performance.now();
  const res = await fetch(new URL(url, base), { headers });
  const ms = performance.now() - start;
  return { res, ms };
}

async function runTargetForPrincipal(target, principal) {
  const headers = principal.token ? { Authorization: `Bearer ${principal.token}` } : {};
  const latencies = [];
  let errors = 0;
  let rateLimited = 0;
  let zero = 0;
  let i = 0;

  async function worker() {
    while (i < requests) {
      const reqIdx = i++;
      try {
        if (target.pageTo && target.pageTo > 1) {
          let cursor = null;
          let lastMs = 0;
          let lastBody = null;
          let failed = false;
          for (let page = 1; page <= target.pageTo; page++) {
            const { res, ms } = await fetchPage(buildUrl(target, reqIdx, cursor), headers);
            lastMs = ms;
            if (res.status === 429) rateLimited++;
            if (!res.ok) {
              errors++;
              latencies.push(ms);
              failed = true;
              break;
            }
            lastBody = await res.json();
            cursor = lastBody.nextCursor ?? null;
            if (!cursor && page < target.pageTo) break;
          }
          if (!failed) {
            latencies.push(lastMs);
            if (!lastBody?.items?.length) zero++;
          }
        } else {
          const { res, ms } = await fetchPage(buildUrl(target, reqIdx, null), headers);
          if (res.status === 429) rateLimited++;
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
        }
      } catch {
        errors++;
        latencies.push(0);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const errorRatio = errors / requests;
  const pass =
    p95 < target.p95Budget &&
    p99 < target.p99Budget &&
    errorRatio < 0.001 &&
    rateLimited === 0;

  return {
    scale,
    mode,
    principal: principal.name,
    name: target.name,
    requests,
    errors,
    rateLimited,
    errorRate: Number(errorRatio.toFixed(4)),
    zero,
    p50: Number(p50.toFixed(1)),
    p95: Number(p95.toFixed(1)),
    p99: Number(p99.toFixed(1)),
    status: pass ? 'PASS' : 'FAIL',
  };
}

let anyFailed = false;
for (const principal of principals) {
  for (const target of targets) {
    const result = await runTargetForPrincipal(target, principal);
    if (result.status !== 'PASS') anyFailed = true;
    console.log(JSON.stringify(result));
  }
}

if (anyFailed) {
  process.exit(1);
}
