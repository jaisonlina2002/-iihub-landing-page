/// <reference types="jest" />

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { resolve } from 'node:path';

import { jest } from '@jest/globals';
import { BadRequestException, Logger, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import JSZip from 'jszip';

import { createProcessorServer } from '../../../media-service/media-store/image-processor';
import { processResumeInChild } from '../../../media-service/media-processor/resume-process';
import { RESUME_MESSAGES, RESUME_UPLOAD, type UploadedResume } from './resume-text';
import { parseResumeText } from './resume-parser';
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
    server = createProcessorServer({
      token: TOKEN,
      resumeText: (file) => processResumeInChild(file, {
        script: resolve('apps/media-service/media-processor/resume-child.ts'),
        execArgv: ['--require', resolve('apps/media-service/media-processor/resume-process.test-loader.cjs')],
      }),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects text resumes both remotely and locally', async () => {
    await expect(new RemoteResumeTextExtractor(url, TOKEN).extract(file(RESUME)))
      .rejects.toThrow(RESUME_MESSAGES.UNSUPPORTED);
    await expect(new LocalResumeTextExtractor().extract(file(RESUME)))
      .rejects.toThrow(RESUME_MESSAGES.UNSUPPORTED);
  });

  it('extracts and parses DOCX through the HTTP processor and isolated child', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${RESUME.trim().split('\n').map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
    const bytes = await zip.generateAsync({ type: 'nodebuffer' });
    const result = await new RemoteResumeTextExtractor(url, TOKEN).extract(file(
      bytes, 'cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ));
    expect(result.kind).toBe('docx');
    expect(parseResumeText(result.text).skills).toEqual(['TypeScript', 'PostgreSQL']);
  });

  it('passes on the refusal with the same message the API would give', async () => {
    const binary = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]); // an .exe header
    const refusal = new RemoteResumeTextExtractor(url, TOKEN).extract(file(binary, 'cv.exe', 'application/octet-stream'));
    await expect(refusal).rejects.toBeInstanceOf(BadRequestException);
    await expect(refusal).rejects.toThrow(RESUME_MESSAGES.UNSUPPORTED);
  });

  it('extracts a PDF through the HTTP processor and isolated child', async () => {
    const document = await PDFDocument.create();
    document.addPage().drawText('Synthetic resume');
    const bytes = Buffer.from(await document.save());
    const result = await new RemoteResumeTextExtractor(url, TOKEN).extract(file(bytes, 'cv.pdf', 'application/pdf'));
    expect(result.kind).toBe('pdf');
    expect(result.text).toContain('Synthetic resume');
  });

  it('passes PDF annotation links through the HTTP processor and child', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage();
    page.drawText('LinkedIn');
    const annotation = document.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [50, 690, 100, 710],
      A: { S: 'URI', URI: PDFString.of('https://www.linkedin.com/in/jaison-abishek-19215b220/') },
    });
    page.node.set(PDFName.of('Annots'), document.context.obj([document.context.register(annotation)]));
    const bytes = Buffer.from(await document.save());
    const result = await new RemoteResumeTextExtractor(url, TOKEN).extract(file(bytes, 'cv.pdf', 'application/pdf'));
    expect(result.links).toEqual({ linkedin: 'https://www.linkedin.com/in/jaison-abishek-19215b220/' });
  });

  it('passes a PDF refusal through the isolated processor with the API message', async () => {
    const document = await PDFDocument.create();
    document.addPage();
    const bytes = Buffer.from(await document.save());
    await expect(new RemoteResumeTextExtractor(url, TOKEN).extract(
      file(bytes, 'cv.pdf', 'application/pdf'),
    )).rejects.toMatchObject({ status: 400, message: RESUME_MESSAGES.NO_TEXT });
  });

  it('refuses an unreadable PDF without logging its contents (markers are no refusal)', async () => {
    const warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      await expect(new RemoteResumeTextExtractor(url, TOKEN).extract(
        file('%PDF-1.7\n/AcroForm private resume text', 'private-name.pdf', 'application/pdf'),
      )).rejects.toThrow(RESUME_MESSAGES.PDF_UNVERIFIABLE);
      expect(warning).not.toHaveBeenCalledWith('resume.guard.reject marker=acroform');
      expect(JSON.stringify(warning.mock.calls)).not.toContain('private');
    } finally {
      warning.mockRestore();
    }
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

  it('reports a timed-out processor as unavailable', async () => {
    const fetchImpl: typeof fetch = async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
    await expect(new RemoteResumeTextExtractor(url, TOKEN, fetchImpl, 20).extract(file(RESUME)))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('uses the processor only when MEDIA_PROCESSOR_URL and _TOKEN are set', () => {
    expect(resumeTextExtractorFor({})).toBeInstanceOf(LocalResumeTextExtractor);
    expect(resumeTextExtractorFor({ MEDIA_PROCESSOR_URL: url, MEDIA_PROCESSOR_TOKEN: TOKEN })).toBeInstanceOf(RemoteResumeTextExtractor);
  });

  it.each([
    { APP_ENV: 'production' },
    { NODE_ENV: 'production' },
    { APP_ENV: 'staging' },
    { MEDIA_PROCESSOR_URL: 'http://processor:4100' },
    { MEDIA_PROCESSOR_URL: 'not-a-url', MEDIA_PROCESSOR_TOKEN: TOKEN },
    { MEDIA_PROCESSOR_URL: 'file:///tmp/processor', MEDIA_PROCESSOR_TOKEN: TOKEN },
    { MEDIA_PROCESSOR_URL: 'http://processor:4100', MEDIA_PROCESSOR_TOKEN: 'short' },
  ])('does not parse locally when processor configuration is missing or invalid: %o', async (env) => {
    await expect(resumeTextExtractorFor(env).extract(file(RESUME))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
