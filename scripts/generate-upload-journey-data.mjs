#!/usr/bin/env node
/**
 * Regenerates `features/landing/uploadJourneyGeometry.ts` from the Figma source
 * file for the "From idea to opportunity" (Why) section animation.
 *
 *   node scripts/generate-upload-journey-data.mjs "<path>/IIHUB New Section.fig" [output.ts]
 *
 * A `.fig` file is a zip archive holding `canvas.fig`, Figma's binary "kiwi"
 * format: a deflated schema chunk followed by a zstd (or deflated) data chunk.
 * This script decodes both, then extracts only the artwork geometry (Tamil Nadu
 * dots, space particles, Earth layers, shields, trails, icons) and the
 * per-element animation data that is too dense to hand-maintain (973 dot pulse
 * offsets, particle drift tracks).
 *
 * Text, colours and the main 18-second timeline live in hand-written files
 * (`UploadJourney.tsx`, `uploadJourneyTimeline.ts`) so they stay editable.
 *
 * Figma stores keyframe positions on a 2x scale relative to the frame's
 * `timelineDuration` (keyframes run 0-36 for an 18 s frame; verified against
 * the exported video), so every keyframe time is halved here.
 *
 * Requires Node 22.15+ (built-in zstd) and the `unzip` command. No npm deps.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const [, , figPath, outArg] = process.argv;
if (!figPath) {
  console.error('Usage: node scripts/generate-upload-journey-data.mjs <file.fig> [output.ts]');
  process.exit(1);
}
const outPath = outArg ?? path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'features/landing/uploadJourneyGeometry.ts');

/* ------------------------------------------------------------------ */
/* 1. Unzip and decode the kiwi container                              */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iihub-fig-'));
execFileSync('unzip', ['-o', '-q', figPath, 'canvas.fig', '-d', tmp]);
const raw = fs.readFileSync(path.join(tmp, 'canvas.fig'));
fs.rmSync(tmp, { recursive: true, force: true });

if (raw.subarray(0, 8).toString() !== 'fig-kiwi') throw new Error('Not a fig-kiwi file');
const chunks = [];
for (let off = 12; off < raw.length; ) {
  const n = raw.readUInt32LE(off);
  chunks.push(raw.subarray(off + 4, off + 4 + n));
  off += 4 + n;
}
const inflate = (c) => (c[0] === 0x28 && c[1] === 0xb5 ? zlib.zstdDecompressSync(c) : zlib.inflateRawSync(c));

class Reader {
  constructor(buf) { this.b = buf; this.i = 0; }
  byte() { return this.b[this.i++]; }
  uint() { let shift = 0, out = 0, b; do { b = this.b[this.i++]; out |= (b & 127) << shift; shift += 7; } while (b & 128 && shift < 35); return out >>> 0; }
  int() { const v = this.uint(); return v & 1 ? ~(v >>> 1) : v >>> 1; }
  uint64() { let shift = 0n, out = 0n, b; do { b = this.b[this.i++]; out |= BigInt(b & 127) << shift; shift += 7n; } while (b & 128); return out; }
  float() {
    if (this.b[this.i] === 0) { this.i++; return 0; }
    let bits = this.b[this.i] | (this.b[this.i + 1] << 8) | (this.b[this.i + 2] << 16) | (this.b[this.i + 3] << 24);
    this.i += 4;
    bits = (bits << 23) | (bits >>> 9);
    const dv = new DataView(new ArrayBuffer(4));
    dv.setInt32(0, bits);
    return dv.getFloat32(0);
  }
  string() { const s = this.i; while (this.b[this.i] !== 0) this.i++; const out = this.b.subarray(s, this.i).toString('utf8'); this.i++; return out; }
}

const schemaReader = new Reader(inflate(chunks[0]));
const defs = [];
for (let k = 0, n = schemaReader.uint(); k < n; k++) {
  const name = schemaReader.string();
  const kind = schemaReader.byte();
  const fields = [];
  for (let j = 0, fc = schemaReader.uint(); j < fc; j++) {
    fields.push({ name: schemaReader.string(), type: schemaReader.int(), isArray: !!schemaReader.byte(), value: schemaReader.uint() });
  }
  defs.push({ name, kind, fields });
}

const dataBuf = inflate(chunks[1]);
const r = new Reader(dataBuf);
const readType = (type) => {
  switch (type) {
    case -1: return !!r.byte();
    case -2: return r.byte();
    case -3: return r.int();
    case -4: return r.uint();
    case -5: return r.float();
    case -6: return r.string();
    case -7: case -8: return r.uint64().toString();
    default: return readDef(defs[type]);
  }
};
const readField = (f) => {
  if (!f.isArray) return readType(f.type);
  const n = r.uint();
  if (f.type === -2) { const s = r.i; r.i += n; return Buffer.from(dataBuf.subarray(s, s + n)); }
  return Array.from({ length: n }, () => readType(f.type));
};
function readDef(def) {
  if (def.kind === 0) { const v = r.uint(); return def.fields.find((x) => x.value === v)?.name ?? v; }
  const o = {};
  if (def.kind === 1) { for (const f of def.fields) o[f.name] = readField(f); return o; }
  for (;;) {
    const fieldId = r.uint();
    if (fieldId === 0) return o;
    const f = def.fields.find((x) => x.value === fieldId);
    if (!f) throw new Error(`Unknown field ${fieldId} in ${def.name}`);
    o[f.name] = readField(f);
  }
}
const message = readDef(defs.find((d) => d.name === 'Message'));
const blobs = message.blobs.map((b) => b.bytes);

/* ------------------------------------------------------------------ */
/* 2. Node graph helpers                                               */
/* ------------------------------------------------------------------ */

const gid = (g) => (g ? `${g.sessionID}:${g.localID}` : null);
const nodes = message.nodeChanges;
const byId = new Map(nodes.map((n) => [gid(n.guid), n]));
const parentOf = (n) => byId.get(gid(n.parentIndex?.guid));
const childrenOf = (n) => nodes.filter((c) => gid(c.parentIndex?.guid) === gid(n.guid));
const findNode = (name, scope) => {
  const hit = nodes.find((n) => n.name === name && (!scope || isInside(n, scope)));
  if (!hit) throw new Error(`Node not found: ${name}`);
  return hit;
};
const isInside = (n, scope) => { for (let c = parentOf(n); c; c = parentOf(c)) if (c === scope) return true; return false; };

const root = nodes.find((n) => n.type === 'FRAME' && n.timelineDuration);
const STAGE_W = root.size.x;
const STAGE_H = root.size.y;
const TIME_SCALE = 0.5; // see header comment
const LOOP = Number(root.timelineDuration) / 1e6;

/** Affine matrix mapping a node's local space into `ancestor` space. */
function matrixTo(n, ancestor) {
  let m = [1, 0, 0, 0, 1, 0];
  for (let c = n; c && c !== ancestor; c = parentOf(c)) {
    const t = c.transform;
    const p = [t.m00, t.m01, t.m02, t.m10, t.m11, t.m12];
    m = [
      p[0] * m[0] + p[1] * m[3], p[0] * m[1] + p[1] * m[4], p[0] * m[2] + p[1] * m[5] + p[2],
      p[3] * m[0] + p[4] * m[3], p[3] * m[1] + p[4] * m[4], p[3] * m[2] + p[4] * m[5] + p[5],
    ];
  }
  return m;
}

const round = (v, dp = 1) => { const f = 10 ** dp; const out = Math.round(v * f) / f; return Object.is(out, -0) ? 0 : out; };

/** Vector network -> SVG path data, transformed into `ancestor` space. */
function vectorPath(n, ancestor, dp = 1, offset = [0, 0]) {
  const buf = blobs[n.vectorData.vectorNetworkBlob];
  let i = 0;
  const u = () => { const v = buf.readUInt32LE(i); i += 4; return v; };
  const f = () => { const v = buf.readFloatLE(i); i += 4; return v; };
  const nv = u(), ns = u(); u();
  const verts = [], segs = [];
  for (let k = 0; k < nv; k++) { u(); verts.push([f(), f()]); }
  for (let k = 0; k < ns; k++) { u(); const a = u(); const t1 = [f(), f()]; const b = u(); const t2 = [f(), f()]; segs.push({ a, b, t1, t2 }); }

  const norm = n.vectorData.normalizedSize ?? n.size;
  const sx = norm.x ? n.size.x / norm.x : 1;
  const sy = norm.y ? n.size.y / norm.y : 1;
  const m = matrixTo(n, ancestor);
  const pt = ([x, y]) => { const lx = x * sx, ly = y * sy; return `${round(m[0] * lx + m[1] * ly + m[2] - offset[0], dp)} ${round(m[3] * lx + m[4] * ly + m[5] - offset[1], dp)}`; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];

  let d = '', last = -1, start = -1;
  for (const s of segs) {
    if (s.a !== last) { d += `M${pt(verts[s.a])}`; start = s.a; }
    const straight = !s.t1[0] && !s.t1[1] && !s.t2[0] && !s.t2[1];
    d += straight ? `L${pt(verts[s.b])}` : `C${pt(add(verts[s.a], s.t1))} ${pt(add(verts[s.b], s.t2))} ${pt(verts[s.b])}`;
    last = s.b;
    if (s.b === start) { d += 'Z'; last = -1; }
  }
  return d;
}

/** Keyframe tracks bound to a node, keyed by field, times in real seconds. */
const keyframesByTrack = new Map();
for (const n of nodes) {
  if (n.type !== 'KEYFRAME') continue;
  const t = gid(n.parentIndex.guid);
  if (!keyframesByTrack.has(t)) keyframesByTrack.set(t, []);
  keyframesByTrack.get(t).push(n);
}
function tracksOf(n) {
  const out = {};
  for (const e of n.parameterConsumptionMap?.entries ?? []) {
    const args = e.variableData.value.expressionValue.expressionArguments;
    const trackId = gid(args[1].value.keyframeTrackParameterValue.parameters[0].value.manual.keyframeTrackId.guid);
    out[e.variableField] = (keyframesByTrack.get(trackId) ?? [])
      .map((k) => [round(Number(k.timelinePosition ?? 0) / 1e6 * TIME_SCALE, 4), round(k.keyframeValue.value.floatValue, 3)])
      .sort((a, b) => a[0] - b[0]);
  }
  return out;
}

const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

/* ------------------------------------------------------------------ */
/* 3. Extract                                                          */
/* ------------------------------------------------------------------ */

// Tamil Nadu dotted silhouette ------------------------------------------------
const tnFrame = findNode('Tamil Nadu · geographic dotted silhouette');
const dotStyles = [];
const styleKey = new Map();
const tnDots = [];
let pulse = null;
for (const d of childrenOf(tnFrame).sort((a, b) => (a.parentIndex.position < b.parentIndex.position ? -1 : 1))) {
  if (d.type !== 'ELLIPSE') continue;
  const ks = tracksOf(d).OPACITY;
  const [base, peak] = [ks[0][1] / 100, Math.max(...ks.map((k) => k[1])) / 100];
  const fill = hex(d.fillPaints[0].color);
  const key = `${fill}|${base}|${peak}|${round(d.size.x, 2)}`;
  if (!styleKey.has(key)) { styleKey.set(key, dotStyles.length); dotStyles.push({ fill, r: round(d.size.x / 2, 2), base, peak }); }
  // Pulse shape: hold, rise to peak, fall back, repeating. Validate it is shared.
  const start = ks[1][0];
  const shape = { rise: round(ks[2][0] - start, 3), fall: round(ks[3][0] - ks[2][0], 3), period: round(ks[4][0] - start, 3) };
  if (!pulse) pulse = shape;
  else if (Math.abs(shape.rise - pulse.rise) > 0.01 || Math.abs(shape.fall - pulse.fall) > 0.01 || Math.abs(shape.period - pulse.period) > 0.01) {
    throw new Error(`Dot ${d.name} has a different pulse shape`);
  }
  const m = matrixTo(d, tnFrame);
  tnDots.push([round(m[2] + d.size.x / 2), round(m[5] + d.size.y / 2), styleKey.get(key), round(start, 3)]);
}
const tnTracks = tracksOf(tnFrame);

// Space ----------------------------------------------------------------------
const space = findNode('Space and Tamil Nadu');
const nebulae = [];
const particles = [];
let particleTrack = null;
for (const n of childrenOf(space)) {
  const p = n.fillPaints[0];
  const m = matrixTo(n, root);
  if (p.type === 'GRADIENT_RADIAL') {
    const stop = p.stops[0].color;
    nebulae.push({ name: n.name, cx: round(m[2] + n.size.x / 2), cy: round(m[5] + n.size.y / 2), rx: round(n.size.x / 2), ry: round(n.size.y / 2), color: hex(stop), opacity: round(stop.a, 3) });
    continue;
  }
  const tracks = tracksOf(n);
  const animated = Boolean(tracks.OPACITY);
  if (animated) particleTrack ??= { opacity: tracks.OPACITY.map(([t, v]) => [t, v / 100]), y: tracks.MOTION_TRANSLATION_Y };
  particles.push([round(m[2] + n.size.x / 2), round(m[5] + n.size.y / 2), round(n.size.x / 2, 2), hex(p.color), round(p.opacity * p.color.a, 2), animated ? 1 : 0]);
}

// Earth ----------------------------------------------------------------------
const earthFrame = findNode('Earth · curved continental surface');
const stroke = (n) => ({ d: vectorPath(n, root), color: hex(n.strokePaints[0].color), opacity: round(n.strokePaints[0].opacity * n.strokePaints[0].color.a, 3), width: round(n.strokeWeight, 2) });
const gradient = (n) => n.fillPaints[0].stops.map((s) => [round(s.position, 3), hex(s.color), round(s.color.a, 3)]);
const earthNamed = (name) => findNode(name, earthFrame);
const continentsFrame = findNode('Geographic continents and country boundaries · stationary');
const coastline = childrenOf(continentsFrame).find((n) => n.fillPaints?.length);
const countries = childrenOf(continentsFrame).filter((n) => n !== coastline);
const earth = {
  scattering: stroke(earthNamed('Blue atmospheric scattering')),
  ocean: { d: vectorPath(earthNamed('Stationary deep-ocean surface'), root), stops: gradient(earthNamed('Stationary deep-ocean surface')) },
  coastline: { d: vectorPath(coastline, root), fill: hex(coastline.fillPaints[0].color), stroke: hex(coastline.strokePaints[0].color), strokeOpacity: round(coastline.strokePaints[0].opacity * coastline.strokePaints[0].color.a, 3), width: round(coastline.strokeWeight, 2) },
  countryStyle: { color: hex(countries[0].strokePaints[0].color), opacity: round(countries[0].strokePaints[0].opacity * countries[0].strokePaints[0].color.a, 3), width: round(countries[0].strokeWeight, 2) },
  countries: Object.fromEntries(countries.map((n) => [n.name.replace(' · geographic land and boundary', ''), vectorPath(n, root)])),
  limb: { d: vectorPath(earthNamed('Stationary ocean depth and limb shading'), root), stops: gradient(earthNamed('Stationary ocean depth and limb shading')) },
  softAtmosphere: stroke(earthNamed('Soft electric-blue atmosphere')),
  rim: stroke(earthNamed('Electric-cyan atmospheric rim')),
  highlight: stroke(earthNamed('Fine upper-atmosphere highlight')),
  travellingLight: stroke(earthNamed('Gentle travelling atmospheric light 1')),
};
const earthTracks = {
  scattering: tracksOf(earthNamed('Blue atmospheric scattering')).OPACITY,
  softAtmosphere: tracksOf(earthNamed('Soft electric-blue atmosphere')).OPACITY,
  light1: tracksOf(earthNamed('Gentle travelling atmospheric light 1')),
  light2: tracksOf(earthNamed('Gentle travelling atmospheric light 2')),
};

// Shields, trails, ticks, document icon ----------------------------------------
const panel = findNode('Persistent glass document');
const panelOrigin = [matrixTo(panel, root)[2], matrixTo(panel, root)[5]];
const shields = {
  left: vectorPath(findNode('Left protective shield'), root, 1, panelOrigin),
  right: vectorPath(findNode('Right protective shield'), root, 1, panelOrigin),
};
const trails = {
  internships: vectorPath(findNode('Internships curved connection'), root),
  funding: vectorPath(findNode('Startup Funding curved connection'), root),
  industry: vectorPath(findNode('Industry Challenges curved connection'), root),
  lab: vectorPath(findNode('Shared Lab Resources curved connection'), root),
};
const checkmark = findNode('Emerald checkmark');
const tick = findNode('Status tick');
const pdf = findNode('PDF page outline');
const glyphs = {
  checkmark: vectorPath(checkmark, checkmark, 2),
  tick: vectorPath(tick, tick, 2),
  pdfPage: vectorPath(pdf, pdf, 2),
};

// Opportunity icons (48 x 48 boxes) -------------------------------------------
const iconFor = (name) => {
  const frame = findNode(name);
  return childrenOf(frame).map((v) => vectorPath(v, frame, 2)).join('');
};
const icons = {
  internships: iconFor('Internships vector icon'),
  funding: iconFor('Startup Funding vector icon'),
  industry: iconFor('Industry Challenges vector icon'),
  lab: iconFor('Shared Lab Resources vector icon'),
};

/* ------------------------------------------------------------------ */
/* 4. Emit                                                             */
/* ------------------------------------------------------------------ */

const json = (v) => JSON.stringify(v);
const out = `/* eslint-disable */
/**
 * GENERATED by scripts/generate-upload-journey-data.mjs from "${path.basename(figPath)}".
 * Do not edit by hand; re-run the script after changing the Figma file.
 *
 * Coordinates are Figma stage pixels (${STAGE_W} x ${STAGE_H}). Times are real
 * seconds within the ${LOOP}s loop. Opacities are 0-1.
 */

export type Keyframes = readonly (readonly [time: number, value: number])[];

export const STAGE = { width: ${STAGE_W}, height: ${STAGE_H}, loop: ${LOOP} } as const;

/** Tamil Nadu dotted silhouette frame (stage px). */
export const TN_FRAME = ${json({ x: round(tnFrame.transform.m02), y: round(tnFrame.transform.m12), width: round(tnFrame.size.x), height: round(tnFrame.size.y) })} as const;
/** Frame opacity keyframes (0-100). */
export const TN_FRAME_OPACITY: Keyframes = ${json(tnTracks.OPACITY)};
export const TN_DOT_STYLES = ${json(dotStyles)} as const;
/** Shared pulse: hold at base, rise to peak, fall back; repeats every \`period\` s. */
export const TN_DOT_PULSE = ${json(pulse)} as const;
/** [cx, cy, styleIndex, firstPulseStart] in TN-frame px. */
export const TN_DOTS: readonly (readonly [number, number, number, number])[] = ${json(tnDots)};

export const NEBULAE = ${json(nebulae)} as const;
/** [cx, cy, r, fill, opacity, drifts] — drifting particles follow PARTICLE_DRIFT. */
export const PARTICLES: readonly (readonly [number, number, number, string, number, number])[] = ${json(particles)};
export const PARTICLE_DRIFT: { opacity: Keyframes; y: Keyframes } = ${json(particleTrack)};

export const EARTH = ${json(earth)} as const;
export const EARTH_TRACKS: {
  scattering: Keyframes;
  softAtmosphere: Keyframes;
  light1: Record<string, Keyframes>;
  light2: Record<string, Keyframes>;
} = ${json(earthTracks)};

/** Shield paths in document-panel px (panel is 520 x 298 at stage 700,365). */
export const SHIELDS = ${json(shields)} as const;
/** Connection trails in stage px. */
export const TRAILS = ${json(trails)} as const;
/** Small glyphs in their own local box (checkmark 24x18, tick 11x9, pdfPage 33x46). */
export const GLYPHS = ${json(glyphs)} as const;
/** Opportunity icon strokes in a 48 x 48 box. */
export const OPPORTUNITY_ICONS = ${json(icons)} as const;
`;
fs.writeFileSync(outPath, out);
console.log(`Wrote ${path.relative(process.cwd(), outPath)} — ${tnDots.length} dots, ${particles.length} particles, ${countries.length} countries, ${(out.length / 1024).toFixed(1)} KB`);
