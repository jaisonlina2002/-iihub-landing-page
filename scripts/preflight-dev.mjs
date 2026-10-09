import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const log = (msg) => console.log(`[preflight] ${msg}`);
const warn = (msg) => console.warn(`[preflight] WARN ${msg}`);
const fail = (msg) => {
  console.error(`[preflight] ERROR ${msg}`);
  process.exit(1);
};

const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { cwd: root, encoding: opts.stdio ? undefined : 'utf8', ...opts });

// ---------------------------------------------------------------------------
// 1. Dependencies (npm ci only when node_modules is missing)
// ---------------------------------------------------------------------------
log('checking dependencies...');
const dep = run('node', [join(root, 'scripts', 'ensure-deps.mjs')], { stdio: 'inherit' });
if (dep.status !== 0) process.exit(dep.status ?? 1);

// ---------------------------------------------------------------------------
// 2. Docker app containers run on their own host ports (:3100/:4100), so they
//    can coexist with host mode. Only inform the user - never stop them.
// ---------------------------------------------------------------------------
const APP_SERVICES = ['identity-access', 'web'];
const dockerVer = run('docker', ['version', '--format', '{{.Server.Version}}']);
if (dockerVer.status === 0) {
  const ps = run('docker', ['compose', 'ps', '--format', '{{.Service}} {{.State}}']);
  const lines = (ps.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const running = lines
    .filter((l) => APP_SERVICES.includes(l.split(' ')[0]))
    .filter((l) => l.endsWith(' running'));

  if (running.length > 0) {
    log(`Docker app container(s) running alongside host mode (this is fine): ${running.map((l) => l.split(' ')[0]).join(', ')}`);
    log('  host web :3000 | host api :4000  vs  docker web :3100 | docker api :4100');
  } else {
    log('no Docker app containers running.');
  }
} else {
  warn("docker CLI not available - assuming ports are free. If the API or web fails to start, check who owns :4000.");
}

// ---------------------------------------------------------------------------
// 3. Host ports :3000 (web) and :4000 (api) must be free before starting.
//    Wait a few seconds for ports to drain after any prior session exits.
// ---------------------------------------------------------------------------
const PORTS = [3000, 4000];
const portFree = (port) =>
  new Promise((resolve) => {
    const srv = createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, '0.0.0.0');
    srv.once('listening', () => srv.close(() => resolve(true)));
  });

log('verifying ports are free...');
let allFree = false;
for (let attempt = 0; attempt < 12; attempt++) {
  const results = await Promise.all(PORTS.map(portFree));
  if (results.every(Boolean)) {
    allFree = true;
    break;
  }
  if (attempt < 11) await new Promise((r) => setTimeout(r, 500));
}

if (!allFree) {
  const busy = (await Promise.all(PORTS.map(async (p) => ({ port: p, free: await portFree(p) }))))
    .filter((x) => !x.free)
    .map((x) => x.port);
  const owners = run('netstat', ['-ano'])
    .stdout.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /LISTENING/i.test(l) && busy.some((p) => new RegExp(`[:.]${p}\\s+`).test(l)))
    .reduce((acc, l) => {
      const parts = l.split(/\s+/);
      const pid = parts[parts.length - 1];
      acc.add(pid);
      return acc;
    }, new Set());
  const pidList = [...owners].join(', ');
  fail(
    `port(s) still in use: ${busy.join(', ')}. ` +
      (pidList
        ? `Owning PID(s): ${pidList}. ` +
          'Likely a leftover dev session - Ctrl+C it, or find it with: ' +
          `tasklist /FI "PID eq ${[...owners][0]}"`
        : 'Run: tasklist /FI "IMAGENAME eq node.exe" and stop leftover node processes.') +
      ' Then re-run npm run dev.'
  );
}

// ---------------------------------------------------------------------------
// 4. Env sanity
// ---------------------------------------------------------------------------
if (!existsSync(join(root, '.env')))
  warn('no root .env found - copy .env.example if you want docker-compose defaults.');
if (!existsSync(join(root, 'services', 'identity-access', '.env')))
  warn('no services/identity-access/.env found - the API may fail to connect to postgres/redis.');

log(`ready - starting web on :3000 and api on :4000`);
console.log('');