#!/usr/bin/env node
/**
 * Scriptable backend health check for the frontend API integration.
 *
 * Usage:
 *   npm run check:health
 *   npm run check:health -- --url http://localhost:3000
 *   npm run check:health -- --timeout 3000
 *   npm run check:health -- --proxy                # Next.js /api/health route
 *   npm run check:health -- --proxy http://localhost:3001/api/health
 *   npm run check:health -- --json                 # machine-readable output
 *
 * Exit code: 0 when the endpoint answers `status: "ok"`, 1 otherwise — safe
 * to use as a CI or container health gate.
 *
 * Values from apps/web/.env.local and .env are loaded (without overriding
 * real environment variables), mirroring how Next.js resolves them.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import axios from 'axios';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile(file) {
  const path = resolve(appDir, file);
  if (!existsSync(path)) return;

  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;

    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const args = process.argv.slice(2);

function flagValue(name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const next = args[index + 1];
  return next === undefined || next.startsWith('--') ? undefined : next;
}

const asJson = args.includes('--json');
const timeoutMs = Number(flagValue('--timeout') ?? 8000);
const proxyFlagIndex = args.indexOf('--proxy');
const useProxy = proxyFlagIndex !== -1;

const target = useProxy
  ? (flagValue('--proxy') ??
    process.env.WEB_URL ??
    'http://localhost:3001/api/health')
  : `${(
      flagValue('--url') ??
      process.env.API_URL ??
      process.env.NEXT_PUBLIC_API_URL ??
      'http://localhost:3000'
    ).replace(/\/+$/, '')}/health`;

const startedAt = Date.now();
let result;

try {
  const response = await axios.get(target, {
    timeout: timeoutMs,
    headers: { Accept: 'application/json' },
    validateStatus: () => true,
  });

  const latencyMs = Date.now() - startedAt;
  const data = response.data;
  const isHealthyBody =
    data !== null && typeof data === 'object' && data.status === 'ok';
  const isHealthyProxyBody =
    data !== null && typeof data === 'object' && data.ok === true;
  const healthy =
    response.status >= 200 &&
    response.status < 300 &&
    (useProxy ? isHealthyProxyBody : isHealthyBody);

  result = {
    ok: healthy,
    mode: useProxy ? 'next-proxy' : 'direct',
    target,
    httpStatus: response.status,
    latencyMs,
    payload: data,
    checkedAt: new Date().toISOString(),
    error: healthy
      ? undefined
      : useProxy
        ? `Expected HTTP 2xx with body { ok: true }, got HTTP ${response.status} ${JSON.stringify(data)}`
        : `Expected HTTP 2xx with body { status: "ok" }, got HTTP ${response.status} ${JSON.stringify(data)}`,
  };
} catch (error) {
  const latencyMs = Date.now() - startedAt;
  const message =
    typeof error?.message === 'string' ? error.message : 'Unknown error';

  result = {
    ok: false,
    mode: useProxy ? 'next-proxy' : 'direct',
    target,
    httpStatus: null,
    latencyMs,
    payload: null,
    checkedAt: new Date().toISOString(),
    error:
      error?.code === 'ECONNABORTED'
        ? `Request timed out after ${timeoutMs}ms`
        : `Could not reach ${target}: ${message}`,
  };
}

if (asJson) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  const marker = result.ok ? 'PASS' : 'FAIL';
  process.stdout.write(`[${marker}] ${result.mode} GET ${result.target}\n`);
  process.stdout.write(
    `       HTTP ${result.httpStatus ?? 'n/a'} in ${result.latencyMs}ms\n`
  );
  if (result.ok) {
    process.stdout.write(`       ${JSON.stringify(result.payload)}\n`);
  } else {
    process.stderr.write(`       ${result.error}\n`);
    if (result.mode === 'direct') {
      process.stderr.write(
        '       Hint: start the backend with `docker compose up -d identity-access`\n' +
          '       or `npm run start:dev` inside services/identity-access.\n'
      );
    }
  }
}

process.exit(result.ok ? 0 : 1);
