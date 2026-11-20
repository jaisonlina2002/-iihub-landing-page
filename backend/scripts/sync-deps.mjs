// Keeps the container's node_modules in step with package-lock.json.
//
// In docker-compose, /app/node_modules is a named volume. Docker copies the
// image's node_modules into it only when the volume is first created, so a
// dependency added later (e.g. @nestjs/jwt) never reaches it - rebuilding the
// image does not help - and the app dies with "Cannot find module".
//
// This records the lockfile's hash inside the volume and reinstalls whenever
// it changes. `npm install`, not `npm ci`: ci tries to delete node_modules
// itself, which fails with EBUSY when node_modules is a mount point.
//
// Plain Node rather than a shell script so Windows CRLF checkouts can't break it.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const STAMP = 'node_modules/.package-lock.sha1';

const want = createHash('sha1')
  .update(readFileSync('package-lock.json'))
  .digest('hex');
const have = existsSync(STAMP) ? readFileSync(STAMP, 'utf8').trim() : '';

if (have === want) {
  console.log('[sync-deps] node_modules matches package-lock.json');
} else {
  console.log('[sync-deps] package-lock.json changed - installing dependencies');
  const result = spawnSync('npm', ['install', '--no-audit', '--no-fund'], {
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  writeFileSync(STAMP, `${want}\n`);
}
