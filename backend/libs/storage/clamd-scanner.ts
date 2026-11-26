import { Socket } from 'node:net';
import type { Readable } from 'node:stream';

import { Logger } from '@nestjs/common';

import type { MalwareScanner, ScanVerdict } from './malware-scanner';

export interface ClamdOptions {
  host: string;
  port: number;
  /**
   * clamd's local socket file. When set, it is used instead of host/port: on
   * staging clamd listens ONLY on this socket, which is mounted into the
   * containers that scan (core, async) and opened through a dedicated group,
   * so no other container can reach the scanner (media gap audit H3).
   */
  socketPath?: string;
  /** Whole-scan deadline; a slow or stuck clamd is "unavailable", never "clean". */
  timeoutMs: number;
}

/**
 * A real malware scanner: ClamAV's daemon (clamd), using its INSTREAM
 * command over its local socket file (socketPath) or TCP (host/port). The file
 * is streamed to clamd, so the scanner needs no access to the media disk
 * (Document 2 §3.3).
 *
 * Fails closed: a connection error, a timeout, a size-limit refusal or any
 * answer that is not exactly "OK" or "... FOUND" is 'unavailable', and the
 * upload stays in quarantine. clamd's StreamMaxLength must be at least the
 * largest upload (50 MB documents): infra/proxy sets it to 60M.
 */
export class ClamdMalwareScanner implements MalwareScanner {
  private readonly logger = new Logger('ClamdMalwareScanner');

  constructor(private readonly options: ClamdOptions) {}

  async scan(content: Readable): Promise<ScanVerdict> {
    try {
      const reply = await this.instream(content);
      if (/^stream: OK$/.test(reply)) return 'clean';
      if (/^stream: .+ FOUND$/.test(reply)) {
        this.logger.warn(`malware.found signature=${reply.slice(8, -6).slice(0, 80)}`);
        return 'infected';
      }
      this.logger.warn(`malware.scan.unexpected reply=${reply.slice(0, 80)}`);
      return 'unavailable';
    } catch (error) {
      this.logger.warn(`malware.scan.unavailable reason=${(error as Error).message.slice(0, 80)}`);
      return 'unavailable';
    } finally {
      content.destroy();
    }
  }

  /** Sends "zINSTREAM", length-prefixed chunks and a zero-length end; returns clamd's reply. */
  private instream(content: Readable): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const socket = new Socket();
      const replies: Buffer[] = [];
      let settled = false;
      const finish = (error: Error | null, value?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        if (error) reject(error);
        else resolve(value ?? '');
      };
      const timer = setTimeout(() => finish(new Error('clamd timeout')), this.options.timeoutMs);

      socket.on('data', (part) => replies.push(part));
      socket.on('error', (error) => finish(error));
      socket.on('close', () => finish(null, Buffer.concat(replies).toString('utf8').replace(/\0+$/, '').trim()));

      const onConnect = () => {
        socket.write('zINSTREAM\0');
        content.on('data', (chunk: Buffer) => {
          const size = Buffer.alloc(4);
          size.writeUInt32BE(chunk.length, 0);
          if (!socket.write(Buffer.concat([size, chunk]))) {
            content.pause();
            socket.once('drain', () => content.resume());
          }
        });
        content.on('error', (error) => finish(error));
        content.on('end', () => socket.write(Buffer.alloc(4)));
      };
      if (this.options.socketPath) socket.connect(this.options.socketPath, onConnect);
      else socket.connect(this.options.port, this.options.host, onConnect);
    });
  }
}
