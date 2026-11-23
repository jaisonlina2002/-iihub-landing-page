/// <reference types="jest" />

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { jest } from '@jest/globals';
import { BadRequestException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';

import { createProcessorServer } from '../../../media-service/media-store/image-processor';
import { RESUME_MESSAGES, RESUME_UPLOAD, type UploadedResume } from './resume-text';
import {
  LocalResumeTextExtractor,
  RemoteResumeTextExtractor,
  resumeTextExtractorFor,
} from './resume-text-extractor';

const TOKEN = 'resume-reader-test-token-0123456789abcdef';
const RESUME = 'Asha Rao\nEducation\nB.Tech Computer Science, 2024\nSkills\nTypeScript, PostgreSQL\n';
const file = (content: Buffer | string, name = 'cv.txt', type = 'text/plain'): UploadedResume => {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return { buffer, originalname: name, mimetype: type, size: buffer.length };
};

describe('resume text extraction in the media processor sandbox', () => {
  let server: Server;
  let url = '';

  beforeAll(async () => {
    server = createProcessorServer({ token: TOKEN });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('reads the text in the processor and gives back the same result as reading it in-process', async () => {
    const remote = await new RemoteResumeTextExtractor(url, TOKEN).extract(file(RESUME));
    const local = await new LocalResumeTextExtractor().extract(file(RESUME));
    expect(remote).toEqual({ text: RESUME, kind: 'txt' });
    expect(remote).toEqual(local);
  });

  it('passes on the refusal with the same message the API would give', async () => {
    const binary = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]); // an .exe header
    const refusal = new RemoteResumeTextExtractor(url, TOKEN).extract(file(binary, 'cv.exe', 'application/octet-stream'));
    await expect(refusal).rejects.toBeInstanceOf(BadRequestException);
    await expect(refusal).rejects.toThrow(RESUME_MESSAGES.UNSUPPORTED);
  });

  it('checks size and emptiness in the API, before sending anything', async () => {
    const fetchImpl = jest.fn<(url: string, init?: RequestInit) => Promise<Response>>();
    const remote = new RemoteResumeTextExtractor(url, TOKEN, fetchImpl);
    await expect(remote.extract(undefined)).rejects.toThrow(RESUME_MESSAGES.MISSING);
    await expect(remote.extract(file(''))).rejects.toThrow(RESUME_MESSAGES.EMPTY);
    const big = file('x');
    big.size = RESUME_UPLOAD.MAX_BYTES + 1;
    await expect(remote.extract(big)).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a wrong token or an unreachable processor is "try again", never a crash or a silent pass', async () => {
    await expect(new RemoteResumeTextExtractor(url, 'wrong-token-wrong-token-wrong-token').extract(file(RESUME)))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(new RemoteResumeTextExtractor('http://127.0.0.1:9', TOKEN).extract(file(RESUME)))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('uses the processor only when MEDIA_PROCESSOR_URL and _TOKEN are set', () => {
    expect(resumeTextExtractorFor({})).toBeInstanceOf(LocalResumeTextExtractor);
    expect(resumeTextExtractorFor({ MEDIA_PROCESSOR_URL: url, MEDIA_PROCESSOR_TOKEN: TOKEN })).toBeInstanceOf(RemoteResumeTextExtractor);
  });
});
