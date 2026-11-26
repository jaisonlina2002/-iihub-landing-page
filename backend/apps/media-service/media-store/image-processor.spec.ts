import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { request } from 'node:http';
import { once } from 'node:events';

import { ImageRejectedError } from './image-processing';
import { createProcessorServer, ImageProcessorUnavailableError, RemoteImageProcessor } from './image-processor';
import sharp from './sharp';

const TOKEN = 'x'.repeat(40);

describe('isolated media processor', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createProcessorServer({ token: TOKEN });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const photo = (w: number, h: number) =>
    sharp({ create: { width: w, height: h, channels: 3, background: '#48c' } }).jpeg().toBuffer();

  it('re-encodes an image on the other side and returns the master and sizes', async () => {
    const remote = new RemoteImageProcessor(url, TOKEN);
    const result = await remote.process(await photo(900, 700), 'avatar', { x: 0, y: 0, width: 700, height: 700 });
    expect([result.width, result.height]).toEqual([700, 700]);
    expect(result.variants.map((v) => v.width)).toEqual([160, 480]);
    expect((await sharp(result.master).metadata()).format).toBe('webp');
  });

  it('passes a rule break back as the same rejection', async () => {
    const remote = new RemoteImageProcessor(url, TOKEN);
    await expect(remote.process(await photo(30, 30), 'avatar', null)).rejects.toEqual(new ImageRejectedError('too_small'));
    await expect(remote.process(Buffer.from('%PDF-1.7'), 'avatar', null)).rejects.toEqual(
      new ImageRejectedError('unsupported_type'),
    );
  });

  it('refuses callers without the token', async () => {
    const intruder = new RemoteImageProcessor(url, 'y'.repeat(40));
    await expect(intruder.process(await photo(100, 100), 'avatar', null)).rejects.toBeInstanceOf(
      ImageProcessorUnavailableError,
    );
    expect((await fetch(`${url}/process`, { method: 'POST' })).status).toBe(401);
  });

  it('answers health checks and nothing else', async () => {
    expect((await fetch(`${url}/health`)).status).toBe(200);
    expect((await fetch(`${url}/anything`)).status).toBe(404);
  });

  it('is "unavailable" (retry later), never "accepted", when it cannot be reached', async () => {
    const down = new RemoteImageProcessor('http://127.0.0.1:1', TOKEN, fetch, 500);
    await expect(down.process(await photo(100, 100), 'avatar', null)).rejects.toBeInstanceOf(
      ImageProcessorUnavailableError,
    );
  });

  it('reserves queue capacity before reading and times out a slow upload', async () => {
    const limited = createProcessorServer({ token: TOKEN, maxQueue: 1, resumeReadTimeoutMs: 200 });
    await new Promise<void>((resolve) => limited.listen(0, '127.0.0.1', resolve));
    const port = (limited.address() as AddressInfo).port;
    try {
      const received = once(limited, 'request');
      const slowResponse = new Promise<number>((resolve, reject) => {
        const slow = request({
          host: '127.0.0.1', port, path: '/resume-text', method: 'POST',
          headers: { authorization: `Bearer ${TOKEN}`, 'content-length': '100' },
        }, (response) => {
          response.resume();
          response.on('end', () => resolve(response.statusCode ?? 0));
        });
        slow.on('error', reject);
        slow.write('a');
      });
      await received;
      const refused = await fetch(`http://127.0.0.1:${port}/resume-text`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}` },
        body: 'other resume',
      });
      expect(refused.status).toBe(503);
      expect(await slowResponse).toBe(408);
    } finally {
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });
});
