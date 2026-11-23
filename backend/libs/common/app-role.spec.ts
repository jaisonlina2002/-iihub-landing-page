import * as fs from 'node:fs';
import * as path from 'node:path';

import { appRole, runsBackgroundWork } from './app-role';

describe('APP_ROLE', () => {
  it('defaults to all: one process does requests and background work', () => {
    expect(appRole({})).toBe('all');
    expect(appRole({ APP_ROLE: '' })).toBe('all');
    expect(runsBackgroundWork({})).toBe(true);
  });

  it('http runs no background work, so copies never send anything twice', () => {
    expect(appRole({ APP_ROLE: 'http' })).toBe('http');
    expect(runsBackgroundWork({ APP_ROLE: 'http' })).toBe(false);
  });

  it('worker runs the background work', () => {
    expect(appRole({ APP_ROLE: ' Worker ' })).toBe('worker');
    expect(runsBackgroundWork({ APP_ROLE: 'worker' })).toBe(true);
  });

  it('refuses an unknown role instead of guessing', () => {
    expect(() => appRole({ APP_ROLE: 'api' })).toThrow(/APP_ROLE must be one of all, http, worker/);
  });
});

/**
 * Every class that starts a timer at boot is a background worker and must ask
 * runsBackgroundWork() first; otherwise each http copy would run it too.
 */
describe('every background worker respects APP_ROLE', () => {
  // Specs run with cwd = backend (ES modules: no __dirname).
  const src = process.cwd();
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (name !== 'generated') walk(full);
      } else if (name.endsWith('.ts') && !/\.(spec|test)\.ts$/.test(name)) {
        files.push(full);
      }
    }
  };
  walk(path.join(src, 'apps'));
  walk(path.join(src, 'libs'));

  // A worker: starts work at boot, on a timer or once (the resume backfill).
  const workers = files.filter((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return /onApplicationBootstrap\s*\(/.test(text) && /setInterval\s*\(|void this\.run\(/.test(text);
  });

  it('finds all 8 workers', () => {
    expect(workers.length).toBeGreaterThanOrEqual(8);
  });

  it.each(workers.map((file) => [path.relative(src, file).replace(/\\/g, '/'), file]))(
    '%s checks runsBackgroundWork()',
    (_name, file) => {
      expect(fs.readFileSync(file, 'utf8')).toMatch(/runsBackgroundWork\(\)/);
    },
  );
});
