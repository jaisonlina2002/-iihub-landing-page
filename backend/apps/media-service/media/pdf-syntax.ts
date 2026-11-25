import { constants as zlibConstants, inflateSync } from 'node:zlib';

/**
 * A byte-level reading of a PDF's object syntax, written for security checks.
 *
 * Why not pdf-lib or PDF.js: both are forgiving parsers. They silently keep one
 * of two duplicate dictionary keys, recover malformed syntax and show only the
 * newest revision of an incrementally updated file, so a hostile entry can be
 * invisible to them and still be acted on by another reader. This reader
 * fails closed on exactly those things:
 *
 *  - every object in the file is read in order, every revision included;
 *  - object streams (compressed objects) are decoded and read the same way;
 *  - a duplicate key in ANY dictionary is a refusal ('ambiguous');
 *  - every cross-reference entry must point at an object this reader read, so
 *    no reader can be steered to bytes hidden inside a stream;
 *  - names are decoded (#xx escapes), so `/J#61vaScript` is JavaScript;
 *  - encrypted files are refused (their objects cannot be checked);
 *  - anything this reader does not understand is a refusal.
 *
 * It does not render or interpret content streams; dictionaries cannot live
 * there. It is one layer: the raw-byte guard and the pdf-lib structure check
 * still run.
 */

export type PdfSyntaxFailure = 'unreadable' | 'unsafe' | 'ambiguous' | 'limit' | 'encrypted';

export class PdfSyntaxError extends Error {
  constructor(readonly reason: PdfSyntaxFailure) {
    super(`PDF syntax check failed: ${reason}`);
    this.name = 'PdfSyntaxError';
  }
}

export type PdfValue =
  | { t: 'name'; v: string }
  | { t: 'num'; v: number; int: boolean }
  | { t: 'str'; bytes: Buffer }
  | { t: 'bool'; v: boolean }
  | { t: 'null' }
  | { t: 'ref'; num: number; gen: number }
  | { t: 'arr'; items: PdfValue[] }
  | { t: 'dict'; entries: Map<string, PdfValue> };

type PdfDict = Extract<PdfValue, { t: 'dict' }>;

export interface PdfSyntaxModel {
  /** Every definition of every object number, in file order (all revisions). */
  objects: Map<number, PdfValue[]>;
  /** Trailer dictionaries and cross-reference stream dictionaries. */
  trailers: PdfDict[];
  /**
   * How many names spelled literally `/OpenAction` (no #-escapes) were read
   * in the file's own bytes. A raw byte search that finds more occurrences
   * than this has found one in a comment, in stream data or in junk.
   */
  literalOpenActionNames: number;
}

const LIMITS = {
  tokens: 4_000_000,
  objects: 20_000,
  depth: 64,
  /** Bytes produced by decoding one stream. */
  streamOutput: 8 * 1024 * 1024,
  /** Bytes produced by decoding all streams together. */
  totalOutput: 32 * 1024 * 1024,
  /** Whitespace allowed between a cross-reference offset and its object. */
  xrefSlack: 16,
} as const;

const WHITESPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const INTEGER = /^[+-]?\d+$/;

type Token =
  | { k: 'name'; v: string; at: number; literal: boolean }
  | { k: 'num'; v: number; int: boolean; at: number }
  | { k: 'str'; bytes: Buffer; at: number }
  | { k: 'kw'; v: string; at: number }
  | { k: 'punct'; v: '<<' | '>>' | '[' | ']'; at: number }
  | { k: 'eof'; at: number };

const ambiguous = () => new PdfSyntaxError('ambiguous');

class Lexer {
  pos: number;
  private tokens = 0;

  constructor(readonly bytes: Buffer, start = 0, private readonly budget = { tokens: 0 }) {
    this.pos = start;
  }

  private skipSpace(): void {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos];
      if (WHITESPACE.has(byte)) {
        this.pos += 1;
      } else if (byte === 0x25) {
        // Comment to end of line.
        while (this.pos < bytes.length && bytes[this.pos] !== 0x0a && bytes[this.pos] !== 0x0d) this.pos += 1;
      } else {
        return;
      }
    }
  }

  next(): Token {
    this.skipSpace();
    const { bytes } = this;
    const at = this.pos;
    if (at >= bytes.length) return { k: 'eof', at };
    if (++this.tokens > LIMITS.tokens || ++this.budget.tokens > LIMITS.tokens) throw new PdfSyntaxError('limit');
    const byte = bytes[at];

    if (byte === 0x3c && bytes[at + 1] === 0x3c) { this.pos += 2; return { k: 'punct', v: '<<', at }; }
    if (byte === 0x3e && bytes[at + 1] === 0x3e) { this.pos += 2; return { k: 'punct', v: '>>', at }; }
    if (byte === 0x5b) { this.pos += 1; return { k: 'punct', v: '[', at }; }
    if (byte === 0x5d) { this.pos += 1; return { k: 'punct', v: ']', at }; }
    if (byte === 0x28) return { k: 'str', bytes: this.literalString(), at };
    if (byte === 0x3c) return { k: 'str', bytes: this.hexString(), at };
    if (byte === 0x2f) {
      const start = this.pos;
      const v = this.name();
      return { k: 'name', v, at, literal: this.pos - start === v.length + 1 };
    }
    // ')', '>', '{', '}' never start a token in object syntax.
    if (DELIMITERS.has(byte)) throw ambiguous();

    let end = at;
    while (end < bytes.length && !WHITESPACE.has(bytes[end]) && !DELIMITERS.has(bytes[end])) end += 1;
    this.pos = end;
    const word = bytes.toString('latin1', at, end);
    if (NUMBER.test(word)) return { k: 'num', v: Number(word), int: INTEGER.test(word), at };
    return { k: 'kw', v: word, at };
  }

  private name(): string {
    const { bytes } = this;
    this.pos += 1;
    const out: number[] = [];
    while (this.pos < bytes.length && !WHITESPACE.has(bytes[this.pos]) && !DELIMITERS.has(bytes[this.pos])) {
      const byte = bytes[this.pos];
      if (byte === 0x23) {
        const hex = bytes.toString('latin1', this.pos + 1, this.pos + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw ambiguous();
        const decoded = parseInt(hex, 16);
        if (decoded === 0) throw ambiguous();
        out.push(decoded);
        this.pos += 3;
      } else {
        out.push(byte);
        this.pos += 1;
      }
    }
    return Buffer.from(out).toString('latin1');
  }

  private literalString(): Buffer {
    const { bytes } = this;
    this.pos += 1;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos++];
      if (byte === 0x5c) {
        const escaped = bytes[this.pos++];
        if (escaped === undefined) break;
        const simple: Record<number, number> = { 0x6e: 0x0a, 0x72: 0x0d, 0x74: 0x09, 0x62: 0x08, 0x66: 0x0c, 0x28: 0x28, 0x29: 0x29, 0x5c: 0x5c };
        if (simple[escaped] !== undefined) {
          out.push(simple[escaped]);
        } else if (escaped >= 0x30 && escaped <= 0x37) {
          let value = escaped - 0x30;
          for (let digit = 0; digit < 2 && bytes[this.pos] >= 0x30 && bytes[this.pos] <= 0x37; digit += 1) {
            value = value * 8 + (bytes[this.pos++] - 0x30);
          }
          out.push(value & 0xff);
        } else if (escaped === 0x0d) {
          if (bytes[this.pos] === 0x0a) this.pos += 1;
        } else if (escaped !== 0x0a) {
          out.push(escaped);
        }
      } else if (byte === 0x28) {
        depth += 1;
        out.push(byte);
      } else if (byte === 0x29) {
        depth -= 1;
        if (depth === 0) return Buffer.from(out);
        out.push(byte);
      } else {
        out.push(byte);
      }
    }
    throw ambiguous();
  }

  private hexString(): Buffer {
    const { bytes } = this;
    this.pos += 1;
    let digits = '';
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos++];
      if (byte === 0x3e) {
        if (digits.length % 2) digits += '0';
        return Buffer.from(digits, 'hex');
      }
      if (WHITESPACE.has(byte)) continue;
      const char = String.fromCharCode(byte);
      if (!/[0-9a-fA-F]/.test(char)) throw ambiguous();
      digits += char;
    }
    throw ambiguous();
  }
}

class Parser {
  private lookahead: Token[] = [];
  /** Names spelled exactly `/OpenAction` that were taken (not just peeked). */
  literalOpenActionNames = 0;

  constructor(readonly lexer: Lexer) {}

  peek(index = 0): Token {
    while (this.lookahead.length <= index) this.lookahead.push(this.lexer.next());
    return this.lookahead[index];
  }

  take(): Token {
    const token = this.peek();
    this.lookahead.shift();
    if (token.k === 'name' && token.literal && token.v === 'OpenAction') this.literalOpenActionNames += 1;
    return token;
  }

  /** Byte position just after the last token taken (no lookahead pending). */
  position(): number {
    if (this.lookahead.length) throw new Error('lookahead pending');
    return this.lexer.pos;
  }

  /** Drops lookahead and moves the lexer; used to skip stream data. */
  seek(position: number): void {
    this.lookahead = [];
    this.lexer.pos = position;
  }

  value(depth = 0): PdfValue {
    if (depth > LIMITS.depth) throw new PdfSyntaxError('limit');
    const token = this.take();
    switch (token.k) {
      case 'name':
        return { t: 'name', v: token.v };
      case 'str':
        return { t: 'str', bytes: token.bytes };
      case 'num': {
        const gen = this.peek();
        const r = this.peek(1);
        if (token.int && token.v >= 0 && gen.k === 'num' && gen.int && gen.v >= 0 && r.k === 'kw' && r.v === 'R') {
          this.take();
          this.take();
          return { t: 'ref', num: token.v, gen: gen.v };
        }
        return { t: 'num', v: token.v, int: token.int };
      }
      case 'kw':
        if (token.v === 'true' || token.v === 'false') return { t: 'bool', v: token.v === 'true' };
        if (token.v === 'null') return { t: 'null' };
        throw ambiguous();
      case 'punct':
        if (token.v === '[') {
          const items: PdfValue[] = [];
          for (;;) {
            const next = this.peek();
            if (next.k === 'punct' && next.v === ']') { this.take(); return { t: 'arr', items }; }
            if (next.k === 'eof') throw ambiguous();
            items.push(this.value(depth + 1));
          }
        }
        if (token.v === '<<') {
          const entries = new Map<string, PdfValue>();
          for (;;) {
            const key = this.take();
            if (key.k === 'punct' && key.v === '>>') return { t: 'dict', entries };
            if (key.k !== 'name') throw ambiguous();
            // The heart of it: two readers may pick different copies of a
            // duplicated key, so a duplicate is never accepted.
            if (entries.has(key.v)) throw ambiguous();
            entries.set(key.v, this.value(depth + 1));
          }
        }
        throw ambiguous();
      default:
        throw ambiguous();
    }
  }
}

const isDict = (value: PdfValue | undefined): value is PdfDict => value?.t === 'dict';
const intOf = (value: PdfValue | undefined): number | null =>
  value?.t === 'num' && value.int ? value.v : null;

function filtersOf(dict: PdfDict): string[] {
  const filter = dict.entries.get('Filter');
  if (!filter) return [];
  if (filter.t === 'name') return [filter.v];
  if (filter.t === 'arr' && filter.items.every((item) => item.t === 'name')) {
    return filter.items.map((item) => (item as { v: string }).v);
  }
  throw ambiguous();
}

/** Flate (with an optional PNG predictor) only; anything else is refused. */
function decodeStream(dict: PdfDict, data: Buffer, budget: { output: number }): Buffer {
  const filters = filtersOf(dict);
  if (filters.length > 1 || (filters.length === 1 && filters[0] !== 'FlateDecode')) throw ambiguous();
  let decoded = data;
  if (filters.length === 1) {
    try {
      decoded = inflateSync(data, {
        maxOutputLength: LIMITS.streamOutput,
        finishFlush: zlibConstants.Z_SYNC_FLUSH,
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw new PdfSyntaxError('limit');
      throw new PdfSyntaxError('unreadable');
    }
  }
  budget.output += decoded.length;
  if (budget.output > LIMITS.totalOutput) throw new PdfSyntaxError('limit');

  let parms = dict.entries.get('DecodeParms');
  if (parms?.t === 'arr' && parms.items.length === 1) parms = parms.items[0];
  if (!parms || parms.t === 'null') return decoded;
  if (!isDict(parms) || filters.length === 0) throw ambiguous();
  const predictor = intOf(parms.entries.get('Predictor')) ?? 1;
  if (predictor === 1) return decoded;
  if (predictor < 10 || predictor > 15) throw ambiguous();
  const columns = intOf(parms.entries.get('Columns')) ?? 1;
  const colors = intOf(parms.entries.get('Colors')) ?? 1;
  const bits = intOf(parms.entries.get('BitsPerComponent')) ?? 8;
  if (columns < 1 || columns > 4096 || colors !== 1 || bits !== 8) throw ambiguous();
  return undoPngPredictor(decoded, columns);
}

function undoPngPredictor(data: Buffer, columns: number): Buffer {
  const rowLength = columns + 1;
  if (data.length % rowLength !== 0) throw ambiguous();
  const rows = data.length / rowLength;
  const out = Buffer.alloc(rows * columns);
  for (let row = 0; row < rows; row += 1) {
    const type = data[row * rowLength];
    for (let column = 0; column < columns; column += 1) {
      const raw = data[row * rowLength + 1 + column];
      const left = column > 0 ? out[row * columns + column - 1] : 0;
      const up = row > 0 ? out[(row - 1) * columns + column] : 0;
      const upLeft = row > 0 && column > 0 ? out[(row - 1) * columns + column - 1] : 0;
      let predicted: number;
      switch (type) {
        case 0: predicted = 0; break;
        case 1: predicted = left; break;
        case 2: predicted = up; break;
        case 3: predicted = (left + up) >> 1; break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          break;
        }
        default: throw ambiguous();
      }
      out[row * columns + column] = (raw + predicted) & 0xff;
    }
  }
  return out;
}

const ENDSTREAM = Buffer.from('endstream', 'latin1');

/**
 * Reads every object of the file, every revision, and the objects inside its
 * object streams. Throws PdfSyntaxError for anything it cannot account for.
 */
export function parsePdfSyntax(input: Uint8Array): PdfSyntaxModel {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new PdfSyntaxError('unreadable');

  const objects = new Map<number, PdfValue[]>();
  const trailers: PdfDict[] = [];
  /** Byte offset of each top-level object, keyed by offset. */
  const objectAt = new Map<number, number>();
  /** Object numbers found inside each object stream. */
  const objectStreams = new Map<number, Set<number>[]>();
  const xrefOffsets: { num: number; offset: number }[] = [];
  const xrefCompressed: { num: number; stream: number }[] = [];
  const budget = { output: 0, tokens: 0 };
  let count = 0;

  const record = (num: number, value: PdfValue) => {
    if (++count > LIMITS.objects) throw new PdfSyntaxError('limit');
    const list = objects.get(num) ?? [];
    list.push(value);
    objects.set(num, list);
  };

  const readObjectStream = (num: number, dict: PdfDict, data: Buffer) => {
    if (dict.entries.has('Extends') && dict.entries.get('Extends')?.t !== 'ref') throw ambiguous();
    const n = intOf(dict.entries.get('N'));
    const first = intOf(dict.entries.get('First'));
    const decoded = decodeStream(dict, data, budget);
    if (n === null || first === null || n < 0 || n > LIMITS.objects || first < 0 || first > decoded.length) {
      throw ambiguous();
    }
    for (const marker of RAW_HOSTILE) if (decoded.includes(marker)) throw new PdfSyntaxError('unsafe');
    const header = new Parser(new Lexer(decoded.subarray(0, first), 0, budget));
    const entries: { num: number; offset: number }[] = [];
    for (let index = 0; index < n; index += 1) {
      const objNum = header.take();
      const offset = header.take();
      if (objNum.k !== 'num' || !objNum.int || offset.k !== 'num' || !offset.int || offset.v < 0) throw ambiguous();
      entries.push({ num: objNum.v, offset: offset.v });
    }
    const contained = new Set<number>();
    for (const entry of entries) {
      const parser = new Parser(new Lexer(decoded, first + entry.offset, budget));
      record(entry.num, parser.value());
      contained.add(entry.num);
    }
    const list = objectStreams.get(num) ?? [];
    list.push(contained);
    objectStreams.set(num, list);
  };

  const readXrefStream = (dict: PdfDict, data: Buffer) => {
    const decoded = decodeStream(dict, data, budget);
    const widths = dict.entries.get('W');
    if (widths?.t !== 'arr' || widths.items.length !== 3) throw ambiguous();
    const w = widths.items.map(intOf);
    if (w.some((width) => width === null || width < 0 || width > 8)) throw ambiguous();
    const [w1, w2, w3] = w as number[];
    const rowLength = w1 + w2 + w3;
    if (rowLength === 0) throw ambiguous();
    const size = intOf(dict.entries.get('Size'));
    if (size === null || size < 0) throw ambiguous();
    const indexValue = dict.entries.get('Index');
    let index: number[] = [0, size];
    if (indexValue) {
      if (indexValue.t !== 'arr' || indexValue.items.length % 2) throw ambiguous();
      index = indexValue.items.map((item) => {
        const value = intOf(item);
        if (value === null || value < 0) throw ambiguous();
        return value;
      });
    }
    const field = (offset: number, width: number) => {
      let value = 0;
      for (let i = 0; i < width; i += 1) value = value * 256 + decoded[offset + i];
      return value;
    };
    let row = 0;
    for (let pair = 0; pair < index.length; pair += 2) {
      for (let i = 0; i < index[pair + 1]; i += 1, row += 1) {
        const at = row * rowLength;
        if (at + rowLength > decoded.length) throw ambiguous();
        const type = w1 === 0 ? 1 : field(at, w1);
        const f2 = field(at + w1, w2);
        const num = index[pair] + i;
        if (type === 1) xrefOffsets.push({ num, offset: f2 });
        else if (type === 2) xrefCompressed.push({ num, stream: f2 });
        else if (type !== 0) throw ambiguous();
      }
    }
  };

  const parser = new Parser(new Lexer(bytes, 0, budget));
  for (;;) {
    const token = parser.take();
    if (token.k === 'eof') break;

    if (token.k === 'num' && token.int) {
      const gen = parser.take();
      const keyword = parser.take();
      if (gen.k !== 'num' || !gen.int || keyword.k !== 'kw' || keyword.v !== 'obj' || token.v < 0) throw ambiguous();
      const value = parser.value();
      let end = parser.take();
      if (end.k === 'kw' && end.v === 'stream') {
        if (!isDict(value)) throw ambiguous();
        // Data starts after the end-of-line that follows the keyword.
        let start = end.at + 'stream'.length;
        if (bytes[start] === 0x0d && bytes[start + 1] === 0x0a) start += 2;
        else if (bytes[start] === 0x0a || bytes[start] === 0x0d) start += 1;
        else throw ambiguous();
        const found = bytes.indexOf(ENDSTREAM, start);
        if (found === -1) throw ambiguous();
        let stop = found;
        const length = value.entries.get('Length');
        if (length?.t === 'num') {
          if (!length.int || length.v < 0 || start + length.v > found) throw ambiguous();
          // Only an end-of-line may sit between the data and `endstream`;
          // otherwise two readers would disagree on where the stream ends.
          for (let at = start + length.v; at < found; at += 1) {
            if (!WHITESPACE.has(bytes[at])) throw ambiguous();
          }
          stop = start + length.v;
        } else if (length?.t !== 'ref') {
          throw ambiguous();
        } else {
          while (stop > start && (bytes[stop - 1] === 0x0a || bytes[stop - 1] === 0x0d)) stop -= 1;
        }
        // A stream whose data lives in another file is refused.
        for (const key of ['F', 'FFilter', 'FDecodeParms']) {
          if (value.entries.has(key)) throw new PdfSyntaxError('unsafe');
        }
        const data = bytes.subarray(start, stop);
        const type = value.entries.get('Type');
        if (type?.t === 'name' && type.v === 'ObjStm') readObjectStream(token.v, value, data);
        if (type?.t === 'name' && type.v === 'XRef') {
          trailers.push(value);
          readXrefStream(value, data);
        }
        parser.seek(found + ENDSTREAM.length);
        end = parser.take();
      }
      if (end.k !== 'kw' || end.v !== 'endobj') throw ambiguous();
      record(token.v, value);
      objectAt.set(token.at, token.v);
      continue;
    }

    if (token.k === 'kw' && token.v === 'xref') {
      for (;;) {
        const head = parser.take();
        if (head.k === 'kw' && head.v === 'trailer') break;
        const total = parser.take();
        if (head.k !== 'num' || !head.int || total.k !== 'num' || !total.int || total.v < 0) throw ambiguous();
        if (total.v > LIMITS.objects) throw new PdfSyntaxError('limit');
        for (let i = 0; i < total.v; i += 1) {
          const offset = parser.take();
          const generation = parser.take();
          const kind = parser.take();
          if (offset.k !== 'num' || !offset.int || generation.k !== 'num' || kind.k !== 'kw') throw ambiguous();
          if (kind.v === 'n') {
            xrefOffsets.push({ num: head.v + i, offset: offset.v });
          } else if (kind.v !== 'f') {
            throw ambiguous();
          }
        }
      }
      const trailer = parser.value();
      if (!isDict(trailer)) throw ambiguous();
      trailers.push(trailer);
      continue;
    }

    if (token.k === 'kw' && token.v === 'startxref') {
      const offset = parser.take();
      if (offset.k !== 'num' || !offset.int) throw ambiguous();
      continue;
    }

    throw ambiguous();
  }

  if (trailers.length === 0) throw new PdfSyntaxError('unreadable');
  for (const trailer of trailers) {
    if (trailer.entries.has('Encrypt')) throw new PdfSyntaxError('encrypted');
  }

  // Every place a reader may be sent by a cross-reference must be an object
  // read above: nothing hides in stream data or between objects.
  for (const { num, offset } of xrefOffsets) {
    let at = offset;
    while (at < bytes.length && WHITESPACE.has(bytes[at]) && at - offset < LIMITS.xrefSlack) at += 1;
    if (objectAt.get(at) !== num) throw ambiguous();
  }
  for (const { num, stream } of xrefCompressed) {
    if (!objectStreams.get(stream)?.some((contained) => contained.has(num))) throw ambiguous();
  }

  return { objects, trailers, literalOpenActionNames: parser.literalOpenActionNames };
}

/** Byte runs refused inside decoded object streams, as the raw guard refuses them in the file. */
const RAW_HOSTILE = [Buffer.from('<?php', 'latin1'), Buffer.from('<script', 'latin1')];

/** Dictionary keys whose presence is refused (active content, embedded files, forms). */
const REFUSED_KEYS = new Set([
  'AA', 'JS', 'JavaScript', 'XFA', 'EmbeddedFiles', 'EF', 'AF', 'RichMediaContent', 'RichMediaSettings', 'AcroForm',
]);

/** Names refused wherever they appear, mirroring the raw-byte markers. */
const REFUSED_NAMES = new Set(['JavaScript', 'JS', 'Launch', 'AcroForm']);

const REFUSED_TYPES = new Set([
  'EmbeddedFile', 'Filespec', 'FileAttachment', 'RichMedia', '3D', 'Movie', 'Screen', 'Sound', 'Rendition', 'PS',
]);

/** The only actions a resume may carry: local navigation and web or mail links. */
const ALLOWED_ACTIONS = new Set(['GoTo', 'URI']);

const REFUSED_ACTIONS = new Set([
  'JavaScript', 'Launch', 'GoToR', 'GoToE', 'GoTo3DView', 'SubmitForm', 'ImportData', 'Rendition',
  'RichMediaExecute', 'ResetForm', 'Hide', 'SetOCGState', 'Sound', 'Movie', 'Thread', 'Trans', 'Named',
]);

const DESTINATION_PARAMETERS: Readonly<Record<string, number>> = {
  XYZ: 3, Fit: 0, FitH: 1, FitV: 1, FitR: 4, FitB: 0, FitBH: 1, FitBV: 1,
};

/** PDF text strings: UTF-16BE with a byte-order mark, otherwise single bytes. */
export function pdfText(bytes: Buffer): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2));
    if (swapped.length % 2) throw ambiguous();
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return bytes.toString('latin1');
}

function definitions(model: PdfSyntaxModel, value: PdfValue): PdfValue[] {
  if (value.t !== 'ref') return [value];
  const found = model.objects.get(value.num);
  if (!found?.length) throw ambiguous();
  // A reference to a reference is not something a resume needs.
  if (found.some((item) => item.t === 'ref')) throw ambiguous();
  return found;
}

function isPage(model: PdfSyntaxModel, ref: PdfValue): boolean {
  if (ref.t !== 'ref') return false;
  const found = model.objects.get(ref.num);
  return !!found?.length && found.every((item) => {
    const type = isDict(item) ? item.entries.get('Type') : undefined;
    return type?.t === 'name' && type.v === 'Page';
  });
}

/** A destination inside this document: a named one, or a page with a recognised view. */
function assertLocalDestination(model: PdfSyntaxModel, value: PdfValue): void {
  for (const target of definitions(model, value)) {
    if (target.t === 'name') {
      if (!target.v) throw ambiguous();
      continue;
    }
    if (target.t === 'str') {
      if (!target.bytes.length) throw ambiguous();
      continue;
    }
    if (target.t !== 'arr' || target.items.length < 2) throw ambiguous();
    const [page, fit, ...parameters] = target.items;
    if (!isPage(model, page)) throw ambiguous();
    if (fit.t !== 'name') throw ambiguous();
    const expected = DESTINATION_PARAMETERS[fit.v];
    if (expected === undefined || parameters.length !== expected) throw ambiguous();
    for (const parameter of parameters) {
      if (parameter.t === 'null' && fit.v !== 'FitR') continue;
      if (parameter.t !== 'num' || !Number.isFinite(parameter.v)) throw ambiguous();
    }
  }
}

/** `<< /S /GoTo /D dest >>` and nothing else: no chained or extra behaviour. */
function assertLocalGoTo(model: PdfSyntaxModel, action: PdfDict): void {
  for (const key of action.entries.keys()) {
    if (!['Type', 'S', 'D'].includes(key)) throw new PdfSyntaxError('unsafe');
  }
  const type = action.entries.get('Type');
  if (type && (type.t !== 'name' || type.v !== 'Action')) throw ambiguous();
  const kind = action.entries.get('S');
  if (kind?.t !== 'name' || kind.v !== 'GoTo') throw new PdfSyntaxError('unsafe');
  const destination = action.entries.get('D');
  if (!destination) throw ambiguous();
  assertLocalDestination(model, destination);
}

/**
 * Every /OpenAction, in every revision and every object stream, opens a page
 * of this document: a destination, or a bare local GoTo action. Anything else
 * - script, launch, remote file, URI, a chained /Next, or a value this check
 * cannot resolve - is refused.
 */
export function assertOpenActionsAreLocalNavigation(model: PdfSyntaxModel, file?: Uint8Array): void {
  if (file) {
    // Every raw `/OpenAction` byte run must be a name this reader read and
    // judged: none may hide in a comment, stream data or trailing junk.
    const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
    const needle = Buffer.from('/OpenAction', 'latin1');
    let occurrences = 0;
    for (let at = bytes.indexOf(needle); at !== -1; at = bytes.indexOf(needle, at + 1)) occurrences += 1;
    if (occurrences !== model.literalOpenActionNames) throw ambiguous();
  }
  forEachDict(model, (dict) => {
    const openAction = dict.entries.get('OpenAction');
    if (!openAction) return;
    for (const target of definitions(model, openAction)) {
      if (isDict(target)) assertLocalGoTo(model, target);
      else assertLocalDestination(model, target);
    }
  });
}

/**
 * Tagged PDFs (Word, LibreOffice, InDesign exports) give structure elements an
 * /A of attribute objects: `<< /O /Layout ... >>`, or an array of them with
 * revision numbers. An attribute object names its owner (/O) and has no /S, so
 * no reader can run it as an action. Anything carrying /S is judged as one.
 */
export function isStructureAttributes(model: PdfSyntaxModel, value: PdfValue): boolean {
  const isAttribute = (item: PdfValue) => isDict(item) && item.entries.has('O') && !item.entries.has('S');
  if (isDict(value)) return isAttribute(value);
  if (value.t !== 'arr' || value.items.length === 0) return false;
  return value.items.every((item) => {
    if (item.t === 'num' && item.int) return true;
    return definitions(model, item).every(isAttribute);
  });
}

function forEachDict(model: PdfSyntaxModel, visit: (dict: PdfDict) => void): void {
  const walk = (value: PdfValue, depth: number) => {
    if (depth > LIMITS.depth) throw new PdfSyntaxError('limit');
    if (value.t === 'arr') {
      for (const item of value.items) walk(item, depth + 1);
    } else if (value.t === 'dict') {
      visit(value);
      for (const item of value.entries.values()) walk(item, depth + 1);
    }
  };
  for (const list of model.objects.values()) for (const value of list) walk(value, 0);
  for (const trailer of model.trailers) walk(trailer, 0);
}

function assertSafeUri(value: PdfValue, model: PdfSyntaxModel): void {
  for (const target of definitions(model, value)) {
    if (target.t !== 'str') throw ambiguous();
    const text = pdfText(target.bytes);
    let parsed: URL;
    try {
      parsed = new URL(text);
    } catch {
      throw new PdfSyntaxError('unsafe');
    }
    if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new PdfSyntaxError('unsafe');
    }
  }
}

/**
 * The full check for an uploaded PDF: a clean read (above), then no active
 * content anywhere in any revision, only local or web/mail link actions, and
 * every OpenAction local navigation.
 */
export function inspectPdfSyntax(input: Uint8Array): PdfSyntaxModel {
  const model = parsePdfSyntax(input);
  forEachDict(model, (dict) => {
    for (const [key, value] of dict.entries) {
      if (REFUSED_KEYS.has(key) || REFUSED_NAMES.has(key)) throw new PdfSyntaxError('unsafe');
      if (value.t === 'name' && REFUSED_NAMES.has(value.v)) throw new PdfSyntaxError('unsafe');
    }
    const type = dict.entries.get('Type');
    const subtype = dict.entries.get('Subtype');
    if (type?.t === 'name' && REFUSED_TYPES.has(type.v)) throw new PdfSyntaxError('unsafe');
    if (subtype?.t === 'name' && REFUSED_TYPES.has(subtype.v)) throw new PdfSyntaxError('unsafe');

    const action = dict.entries.get('S');
    if (action?.t === 'name' && REFUSED_ACTIONS.has(action.v)) throw new PdfSyntaxError('unsafe');
    // An annotation's or outline item's /A must be an allowed action.
    const attached = dict.entries.get('A');
    if (attached) {
      for (const target of definitions(model, attached)) {
        if (isStructureAttributes(model, target)) continue;
        if (!isDict(target)) throw ambiguous();
        const kind = target.entries.get('S');
        if (kind?.t !== 'name' || !ALLOWED_ACTIONS.has(kind.v)) throw new PdfSyntaxError('unsafe');
      }
    }
    const isAction = (type?.t === 'name' && type.v === 'Action') ||
      (action?.t === 'name' && ALLOWED_ACTIONS.has(action.v));
    if (isAction) {
      if (action?.t !== 'name' || !ALLOWED_ACTIONS.has(action.v)) throw new PdfSyntaxError('unsafe');
      if (dict.entries.has('Next')) throw new PdfSyntaxError('unsafe');
      if (action.v === 'URI') {
        const uri = dict.entries.get('URI');
        if (!uri) throw ambiguous();
        assertSafeUri(uri, model);
      } else {
        const destination = dict.entries.get('D');
        if (!destination) throw ambiguous();
        assertLocalDestination(model, destination);
      }
    }
  });
  assertOpenActionsAreLocalNavigation(model, input);
  return model;
}
