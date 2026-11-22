#!/usr/bin/env node
// Fails when a folder that people navigate into has no README.md.
// Every such README says what the folder is for and what is inside it.
// CI runs this as its first step ("Every folder has a README"); run it locally with: node scripts/check-readmes.mjs
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

// Folders that never need one: generated, vendored, test data, or explained
// by their parent's README.
const SKIP = new Set([
  'node_modules', 'dist', '.next', 'coverage', 'var', 'generated', 'geoip',
  'dto', '__fixtures__', '__mocks__', 'migrations', 'evidence', 'public', 'ISSUE_TEMPLATE',
]);

// Which folders must have a README: these, and every folder directly inside
// the ones marked with /*.
const RULES = [
  // Not .github itself: GitHub would show .github/README.md as the repository's home page.
  '.github/workflows',
  'backend', 'backend/scripts', 'backend/apps', 'backend/apps/*', 'backend/apps/*/*', 'backend/libs', 'backend/libs/*', 'backend/libs/*/*', 'backend/test', 'backend/test/*',
  'database', 'database/*', 'database/*/*',
  'docs', 'docs/*',
  'frontend', 'frontend/*', 'frontend/shared/*',
  'frontend/web/docs', 'frontend/web/scripts', 'frontend/web/src', 'frontend/web/src/*',
  'frontend/web/src/app/*', 'frontend/web/src/features/*', 'frontend/web/src/features/*/*', 'frontend/web/src/shared/*',
  'infra', 'infra/*', 'infra/*/*',
  'scripts',
];

const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const children = (dir) => readdirSync(join(root, dir)).filter((n) => !SKIP.has(n) && !n.startsWith('.') && isDir(join(root, dir, n)));

function expand(rule) {
  const parts = rule.split('/');
  let dirs = [''];
  for (const part of parts) {
    const next = [];
    for (const d of dirs) {
      if (part === '*') next.push(...children(d || '.').map((n) => (d ? `${d}/${n}` : n)));
      else if (isDir(join(root, d, part)) && !SKIP.has(part)) next.push(d ? `${d}/${part}` : part);
    }
    dirs = next;
  }
  return dirs;
}

const required = [...new Set(RULES.flatMap(expand))].sort();
const missing = required.filter((d) => !existsSync(join(root, d, 'README.md')));
if (missing.length) {
  console.error(`These folders need a README.md (what the folder is for, what is inside):\n${missing.map((d) => `  ${d}/`).join('\n')}`);
  process.exit(1);
}
console.log(`README check: ${required.length} folders, all have a README.md.`);
