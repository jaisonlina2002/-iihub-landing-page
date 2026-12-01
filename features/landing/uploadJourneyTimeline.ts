import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import {
  EARTH_TRACKS,
  PARTICLE_DRIFT,
  STAGE,
  TN_DOT_PULSE,
  TN_DOT_STYLES,
  TN_FRAME_OPACITY,
  type Keyframes,
} from './uploadJourneyGeometry';

/**
 * The 18-second "From idea to opportunity" sequence, transcribed from the Figma
 * motion keyframes (IIHUB New Section.fig). All times are real seconds.
 *
 * Every value pair is [time, value]. Between two keyframes the value eases with
 * Figma's "ease in and out" curve, cubic-bezier(.42, 0, .58, 1), unless the
 * track is marked linear.
 */

gsap.registerPlugin(CustomEase);
const FIGMA_EASE = CustomEase.create('ujFigmaInOut', 'M0,0 C0.42,0 0.58,1 1,1');

export const LOOP_SECONDS = STAGE.loop;

/** Progress bar: Figma animates width from 1px to 456px, linearly. */
const PROGRESS_MIN = 1 / 456;

export const TIMELINE = {
  stageTitles: [
    [[0, 1], [4.2, 1], [4.5, 0], [16.5, 0], [17.3, 1], [18, 1]],
    [[0, 0], [4.6, 0], [5.05, 1], [8.4, 1], [9, 0], [18, 0]],
    [[0, 0], [8.6, 0], [9.05, 1], [15.3, 1], [15.9, 0], [18, 0]],
  ] as Keyframes[],

  /** Glass document rises 12px on entry and sinks back before the loop. */
  panelY: [[0, 12], [1, 0], [15.5, 0], [17.5, 12], [18, 12]] as Keyframes,

  uploadState: [[0, 1], [4.45, 1], [4.8, 0], [16.5, 0], [17.2, 1], [18, 1]] as Keyframes,
  /** Linear. */
  progress: [[0, PROGRESS_MIN], [0.6, PROGRESS_MIN], [4, 1], [16.3, 1], [17.2, PROGRESS_MIN], [18, PROGRESS_MIN]] as Keyframes,
  /** Counter steps 0% -> 100% linearly (Figma: 101 swapped text layers). */
  counter: { start: 0.633, end: 4, hideAt: 16.301, resetAt: 17.201 },

  scanOpacity: [[0, 0], [4.4, 0], [4.65, 1], [6.15, 1], [6.4, 0], [18, 0]] as Keyframes,
  /** Scan line travels 185px down the 298px panel (top 67px -> 252px). */
  scanTravel: [[0, 0], [4.6, 0], [6.25, 1], [18, 1]] as Keyframes,

  shieldOpacity: [[0, 0], [5.2, 0], [5.5, 0.8], [15.5, 0.8], [16.3, 0], [18, 0]] as Keyframes,
  shieldDraw: [[0, 0], [5.2, 0], [6.6, 1], [18, 1]] as Keyframes,

  verifiedState: [[0, 0], [6.5, 0], [6.95, 1], [15.7, 1], [16.3, 0], [18, 0]] as Keyframes,

  /** Ownership recorded, ready to patent, NDA protected — 0.25s apart. */
  proofs: [0, 1, 2].map((i) => [
    [0, 0], [6.75 + 0.25 * i, 0], [7.2 + 0.25 * i, 1], [15.5, 1], [16.1, 0], [18, 0],
  ]) as Keyframes[],

  /**
   * Opportunities appear 0.8s apart and leave 0.3s apart, in the order
   * internships, startup funding, industry challenges, shared lab resources.
   * `side` is -1 for left-hand items and 1 for right-hand items.
   */
  opportunities: [0, 1, 2, 3].map((i) => {
    const a = 0.8 * i; // appear offset
    const r = 0.3 * i; // retract offset
    const side = i % 2 === 0 ? -1 : 1;
    return {
      trailOpacity: [[0, 0], [8.6 + a, 0], [8.9 + a, 0.8], [14.1 + r, 0.8], [14.8 + r, 0], [18, 0]],
      trailDraw: [[0, 0], [8.6 + a, 0], [9.45 + a, 1], [14.1 + r, 1], [14.7 + r, 0], [18, 0]],
      opacity: [[0, 0], [8.9 + a, 0], [9.45 + a, 1], [14.1 + r, 1], [14.65 + r, 0], [18, 0]],
      x: [[0, -18 * side], [8.9 + a, -18 * side], [9.6 + a, 0], [14.1 + r, 0], [14.7 + r, 24 * side], [18, 24 * side]],
      y: [[0, 8], [8.9 + a, 8], [9.6 + a, 0], [14.1 + r, 0], [14.7 + r, -4], [18, 8]],
    } as Record<'trailOpacity' | 'trailDraw' | 'opacity' | 'x' | 'y', Keyframes>;
  }),
} as const;

/** A static frame showing the finished journey, used for reduced motion. */
export const REST_TIME = 12;

export type JourneyElements = {
  stageTitles: Element[];
  panel: Element;
  uploadState: Element;
  progressFill: Element;
  counter: Element;
  /** The number inside the counter (the % sign is a sibling). */
  counterValue: Element;
  scan: Element;
  shields: Element;
  shieldPaths: Element[];
  verifiedState: Element;
  proofs: Element[];
  trails: Element[];
  opportunities: Element[];
  tnMap: Element;
  /** Dot groups; `data-style` and `data-start` drive their pulse. */
  dotGroups: Element[];
  driftingParticles: Element[];
  scattering: Element;
  softAtmosphere: Element;
  travellingLights: [Element, Element];
};

type ValueMap = (value: number) => number | string;

/**
 * Adds a keyframe track to `tl`: an initial set at 0 plus one tween per
 * changing segment, so the track replays identically on every loop.
 */
function addTrack(
  tl: gsap.core.Timeline,
  targets: gsap.TweenTarget,
  prop: string,
  keyframes: Keyframes,
  { map = (v) => v, ease = FIGMA_EASE }: { map?: ValueMap; ease?: gsap.EaseString | gsap.EaseFunction } = {},
) {
  tl.set(targets, { [prop]: map(keyframes[0][1]) }, 0);
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const [t0, v0] = keyframes[i];
    const [t1, v1] = keyframes[i + 1];
    if (v0 === v1 || t1 <= t0) continue;
    tl.fromTo(
      targets,
      { [prop]: map(v0) },
      { [prop]: map(v1), duration: t1 - t0, ease, immediateRender: false },
      t0,
    );
  }
}

const percent = (v: number) => v / 100;
/** stroke-dashoffset for a path with pathLength=1 trimmed from 0 to `v`. */
const trimEnd = (v: number) => 1 - v;

export function buildJourneyTimeline(el: JourneyElements): gsap.core.Timeline {
  const tl = gsap.timeline({ repeat: -1, paused: true });

  // Stage titles --------------------------------------------------------------
  el.stageTitles.forEach((title, i) => addTrack(tl, title, 'opacity', TIMELINE.stageTitles[i]));

  // Upload -------------------------------------------------------------------
  addTrack(tl, el.panel, 'y', TIMELINE.panelY);
  addTrack(tl, el.uploadState, 'opacity', TIMELINE.uploadState);
  addTrack(tl, el.progressFill, 'scaleX', TIMELINE.progress, { ease: 'none' });

  const { counter } = TIMELINE;
  // Tween the number's text directly (snapped to integers) so seeking renders it too.
  tl.set(el.counterValue, { innerText: 0 }, 0)
    .set(el.counter, { opacity: 1 }, 0)
    .fromTo(
      el.counterValue,
      { innerText: 0 },
      { innerText: 100, snap: { innerText: 1 }, duration: counter.end - counter.start, ease: 'none', immediateRender: false },
      counter.start,
    )
    .set(el.counter, { opacity: 0 }, counter.hideAt)
    .set(el.counterValue, { innerText: 0 }, counter.hideAt + 0.01)
    .set(el.counter, { opacity: 1 }, counter.resetAt);

  // Protect & verify ---------------------------------------------------------------
  addTrack(tl, el.scan, 'opacity', TIMELINE.scanOpacity);
  addTrack(tl, el.scan, 'top', TIMELINE.scanTravel, { map: (v) => `${((67 + 185 * v) / 298) * 100}%` });
  addTrack(tl, el.shields, 'opacity', TIMELINE.shieldOpacity);
  addTrack(tl, el.shieldPaths, 'strokeDashoffset', TIMELINE.shieldDraw, { map: trimEnd });
  addTrack(tl, el.verifiedState, 'opacity', TIMELINE.verifiedState);
  el.proofs.forEach((proof, i) => addTrack(tl, proof, 'opacity', TIMELINE.proofs[i]));

  // Connect ------------------------------------------------------------------------
  TIMELINE.opportunities.forEach((track, i) => {
    const trail = el.trails[i];
    const item = el.opportunities[i];
    if (trail) {
      addTrack(tl, trail, 'opacity', track.trailOpacity);
      addTrack(tl, trail, 'strokeDashoffset', track.trailDraw, { map: trimEnd });
    }
    if (item) {
      addTrack(tl, item, 'opacity', track.opacity);
      addTrack(tl, item, 'x', track.x);
      addTrack(tl, item, 'y', track.y);
    }
  });

  // Ambient: Tamil Nadu map ---------------------------------------------------------
  addTrack(tl, el.tnMap, 'opacity', TN_FRAME_OPACITY, { map: percent });
  const { rise, fall, period } = TN_DOT_PULSE;
  el.dotGroups.forEach((group) => {
    const style = TN_DOT_STYLES[Number(group.getAttribute('data-style'))];
    const start = Number(group.getAttribute('data-start'));
    if (!style) return;
    tl.set(group, { opacity: style.base }, 0);
    for (let t = start; t + rise + fall <= LOOP_SECONDS; t += period) {
      tl.fromTo(group, { opacity: style.base }, { opacity: style.peak, duration: rise, ease: FIGMA_EASE, immediateRender: false }, t)
        .fromTo(group, { opacity: style.peak }, { opacity: style.base, duration: fall, ease: FIGMA_EASE, immediateRender: false }, t + rise);
    }
  });

  // Ambient: space and Earth ---------------------------------------------------------
  addTrack(tl, el.driftingParticles, 'opacity', PARTICLE_DRIFT.opacity);
  addTrack(tl, el.driftingParticles, 'y', PARTICLE_DRIFT.y);
  addTrack(tl, el.scattering, 'opacity', EARTH_TRACKS.scattering, { map: percent });
  addTrack(tl, el.softAtmosphere, 'opacity', EARTH_TRACKS.softAtmosphere, { map: percent });
  [EARTH_TRACKS.light1, EARTH_TRACKS.light2].forEach((light, i) => {
    const target = el.travellingLights[i];
    addTrack(tl, target, 'opacity', light.OPACITY, { map: percent });
    // A 6%-long dash slides along the rim: offset = -trimStart (linear in Figma).
    addTrack(tl, target, 'strokeDashoffset', light.PATH_TRIM_START, { map: (v) => -v, ease: 'none' });
  });

  // Pin the loop to exactly 18 seconds.
  tl.set({}, {}, LOOP_SECONDS);
  return tl;
}
