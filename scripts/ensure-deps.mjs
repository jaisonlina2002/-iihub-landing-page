import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const apps = [
  ['api', join(root, 'services', 'identity-access')],
  ['web', join(root, 'apps', 'web')],
];

let needsInstall = false;
for (const [, dir] of apps) {
  if (!existsSync(join(dir, 'node_modules'))) {
    needsInstall = true;
    break;
  }
}

if (!needsInstall) {
  console.log('deps already installed in all apps - starting dev servers');
  process.exit(0);
}

for (const [name, dir] of apps) {
  if (existsSync(join(dir, 'node_modules'))) continue;
  console.log(`[${name}] installing dependencies (npm ci)...`);
  const result = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], {
    cwd: dir,
    stdio: 'inherit',
    shell: true,
  });
  if (result.status !== 0) {
    console.error(`[${name}] dependency install failed (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
}