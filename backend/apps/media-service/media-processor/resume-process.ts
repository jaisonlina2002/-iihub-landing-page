import { fork } from 'node:child_process';
import { resolve } from 'node:path';

import { BadRequestException, Logger, PayloadTooLargeException } from '@nestjs/common';

import { isPdfGuardMarker } from '../media/upload-guard';
import {
  RESUME_MESSAGES,
  type ExtractedResumeText,
  type ResumeKind,
  type UploadedResume,
} from '../../profile-service/profile/resume/resume-text';
import { normaliseResumeLinks } from '../../profile-service/profile/resume/resume-parser';

export const RESUME_TEXT_MAX_BYTES = 512 * 1024;
const MAX_OUTPUT_BYTES = 3 * 1024 * 1024 + 4096;
const EXECUTION_TIMEOUT_MS = 20_000;
const knownMessages = new Set<string>(Object.values(RESUME_MESSAGES));
const kinds: readonly ResumeKind[] = ['pdf', 'docx'];

/** Untrusted documents are opened in a child with no inherited environment. */
export function processResumeInChild(
  file: UploadedResume,
  options: { script?: string; timeoutMs?: number; execArgv?: string[] } = {},
): Promise<ExtractedResumeText> {
  const script = options.script ?? resolve(__dirname, 'resume-child.js');
  const child = fork(script, [], {
    env: { NODE_ENV: 'production' },
    execArgv: ['--max-old-space-size=256', ...(options.execArgv ?? [])],
    serialization: 'advanced',
    stdio: ['ignore', 'pipe', 'ignore', 'ipc'],
  });

  return new Promise((resolveResult, reject) => {
    if (!child.stdout) {
      child.kill('SIGKILL');
      reject(new Error('Resume processor output is unavailable'));
      return;
    }
    const chunks: Buffer[] = [];
    let outputSize = 0;
    let failure: string | undefined;
    const terminate = (reason: string) => {
      if (failure) return;
      failure = reason;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => terminate('timed out'), options.timeoutMs ?? EXECUTION_TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => {
      outputSize += chunk.length;
      if (outputSize > MAX_OUTPUT_BYTES) return terminate('output limit exceeded');
      chunks.push(chunk);
    });
    child.on('error', () => { failure = 'could not start'; });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (failure || code !== 0) return reject(new Error(`Resume processor ${failure ?? 'failed'}`));
      let output: unknown;
      try {
        output = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return reject(new Error('Resume processor returned invalid output'));
      }
      if (!output || typeof output !== 'object' || Array.isArray(output)) {
        return reject(new Error('Resume processor returned invalid output'));
      }
      const body = output as { status?: unknown; text?: unknown; kind?: unknown; links?: unknown; message?: unknown; pdfMarker?: unknown };
      const kind = kinds.find((candidate) => candidate === body.kind);
      if (
        body.status === 200 && typeof body.text === 'string' &&
        Buffer.byteLength(body.text, 'utf8') <= RESUME_TEXT_MAX_BYTES &&
        kind
      ) {
        const links = normaliseResumeLinks(body.links);
        return resolveResult({ text: body.text, kind, ...(Object.keys(links).length ? { links } : {}) });
      }
      if (typeof body.message === 'string' && knownMessages.has(body.message)) {
        if (body.status === 400 && body.message === RESUME_MESSAGES.UNSAFE_CONTENT && isPdfGuardMarker(body.pdfMarker)) {
          new Logger('ResumeProcessor').warn(`resume.guard.reject marker=${body.pdfMarker}`);
        }
        if (body.status === 400) return reject(new BadRequestException(body.message));
        if (body.status === 413) return reject(new PayloadTooLargeException(body.message));
      }
      reject(new Error('Resume processor failed'));
    });
    child.send(file, (error) => {
      if (error) terminate('could not receive input');
    });
  });
}
