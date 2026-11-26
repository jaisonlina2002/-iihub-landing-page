import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { findPdfGuardMarkers, RESUME_GUARD_RULES, UploadGuard } from '../apps/media-service/media/upload-guard';

const script = resolve('scripts/diagnose-pdf-markers.ts');
const env = { ...process.env, NODE_OPTIONS: '', TS_NODE_COMPILER_OPTIONS: '{"rootDir":"."}' };
const run = (input: Buffer) =>
  spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', script, '-'], {
    cwd: process.cwd(), input, encoding: 'utf8', env,
  });

describe('local PDF marker diagnostic', () => {
  it('outputs only all fixed marker labels, in guard order', async () => {
    const input = Buffer.from('%PDF-1.4\nprivate-sentinel /AcroForm /JS /JavaScript /OpenAction');
    const result = run(input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('javascript\njs\nopen-action\nacroform\n');
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain('private-sentinel');
    const guard = await new UploadGuard(RESUME_GUARD_RULES).guard({
      buffer: input, filename: 'resume.pdf', declaredMime: 'application/pdf',
    });
    // The markers are reported, but a resume is no longer refused for them.
    expect(guard).toMatchObject({ ok: true, kind: 'pdf' });
    expect(findPdfGuardMarkers(input)).toEqual(result.stdout.trim().split('\n'));
  });

  it('produces no output when there are no matches', () => {
    const result = run(Buffer.from('%PDF-1.4\nprivate-sentinel'));
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('');
  });

  it('reads a selected file in bounded chunks without displaying its path or contents', () => {
    const bootstrap = `
      const fs = require('node:fs/promises');
      const input = Buffer.from('%PDF-1.4 private-sentinel /OpenAction');
      let position = 0;
      fs.open = async () => ({
        stat: async () => ({ size: input.length, isFile: () => true }),
        read: async (target, offset, length) => {
          const count = Math.min(3, length, input.length - position);
          input.copy(target, offset, position, position + count);
          position += count;
          return { bytesRead: count };
        },
        close: async () => {},
      });
      process.argv = ['node', 'diagnostic', '/private-sentinel.pdf'];
      require(${JSON.stringify(script)});
    `;
    const result = spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', '-e', bootstrap], {
      cwd: process.cwd(), encoding: 'utf8', env,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('open-action\n');
    expect(result.stderr).toBe('');
  });

  it('rejects invalid and oversized input without echoing any content', () => {
    for (const input of [
      Buffer.from('private-sentinel'),
      Buffer.concat([Buffer.from('%PDF- private-sentinel'), Buffer.alloc(RESUME_GUARD_RULES.maxBytes)]),
    ]) {
      const result = run(input);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).not.toContain('private-sentinel');
    }
  });

  it('does not disclose the selected path when opening fails', () => {
    const result = spawnSync(process.execPath, [
      '-r', 'ts-node/register/transpile-only', script, '/nonexistent/private-sentinel.pdf',
    ], { cwd: process.cwd(), encoding: 'utf8', env });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).not.toContain('private-sentinel');
  });
});
