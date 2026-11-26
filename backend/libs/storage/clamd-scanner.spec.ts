import { mkdtempSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { ClamdMalwareScanner } from './clamd-scanner';
import { malwareScannerMode } from './malware-scanner';

/** A fake clamd: reads the INSTREAM frames and answers with `reply(content)`. */
function fakeClamd(
  reply: (content: Buffer) => string | null,
  socketPath?: string,
): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((socket: Socket) => {
      let buffer = Buffer.alloc(0);
      socket.on('data', (part) => {
        buffer = Buffer.concat([buffer, part]);
        const command = 'zINSTREAM\0';
        if (buffer.length < command.length) return;
        let offset = command.length;
        const chunks: Buffer[] = [];
        while (buffer.length >= offset + 4) {
          const size = buffer.readUInt32BE(offset);
          if (size === 0) {
            const answer = reply(Buffer.concat(chunks));
            if (answer !== null) socket.end(`${answer}\0`);
            return;
          }
          if (buffer.length < offset + 4 + size) return;
          chunks.push(buffer.subarray(offset + 4, offset + 4 + size));
          offset += 4 + size;
        }
      });
    });
    if (socketPath) server.listen(socketPath, () => resolve({ server, port: 0 }));
    else server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port }));
  });
}

describe('ClamdMalwareScanner', () => {
  const servers: Server[] = [];
  afterAll(() => servers.forEach((s) => s.close()));

  const scannerFor = async (reply: (content: Buffer) => string | null, timeoutMs = 2_000) => {
    const { server, port } = await fakeClamd(reply);
    servers.push(server);
    return new ClamdMalwareScanner({ host: '127.0.0.1', port, timeoutMs });
  };

  it('reports clean, streaming the whole file', async () => {
    let seen = 0;
    const scanner = await scannerFor((content) => {
      seen = content.length;
      return 'stream: OK';
    });
    expect(await scanner.scan(Readable.from([Buffer.alloc(100_000), Buffer.alloc(5)]))).toBe('clean');
    expect(seen).toBe(100_005);
  });

  it('reports infected', async () => {
    const scanner = await scannerFor(() => 'stream: Eicar-Test-Signature FOUND');
    expect(await scanner.scan(Readable.from([Buffer.from('X5O!P%@AP')]))).toBe('infected');
  });

  it('scans over a local socket file when socketPath is set (host/port ignored)', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'clamd-')), 'clamd.sock');
    const { server } = await fakeClamd(() => 'stream: OK', path);
    servers.push(server);
    const scanner = new ClamdMalwareScanner({ host: '203.0.113.1', port: 1, socketPath: path, timeoutMs: 2_000 });
    expect(await scanner.scan(Readable.from([Buffer.from('hello')]))).toBe('clean');
  });

  it('fails closed when the socket file is missing', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'clamd-')), 'absent.sock');
    const scanner = new ClamdMalwareScanner({ host: '127.0.0.1', port: 1, socketPath: path, timeoutMs: 2_000 });
    expect(await scanner.scan(Readable.from([Buffer.from('hello')]))).toBe('unavailable');
  });

  it('fails closed on size limits, odd answers, timeouts and no daemon', async () => {
    expect(await (await scannerFor(() => 'INSTREAM size limit exceeded. ERROR')).scan(Readable.from([Buffer.from('a')]))).toBe('unavailable');
    expect(await (await scannerFor(() => null, 200)).scan(Readable.from([Buffer.from('a')]))).toBe('unavailable');
    const nobody = new ClamdMalwareScanner({ host: '127.0.0.1', port: 1, timeoutMs: 500 });
    expect(await nobody.scan(Readable.from([Buffer.from('a')]))).toBe('unavailable');
  });

  it('is selectable everywhere, production included', () => {
    expect(malwareScannerMode({ MALWARE_SCANNER: 'clamd', APP_ENV: 'production' })).toBe('clamd');
    expect(malwareScannerMode({ MALWARE_SCANNER: 'simulated-clean', APP_ENV: 'production' })).toBe('quarantine-all');
  });
});
