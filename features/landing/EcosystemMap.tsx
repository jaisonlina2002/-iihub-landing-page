'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { BASE_PATH } from '@/shared/utils/basePath';

import { PILLARS } from './content';

type PillarName = (typeof PILLARS)[number]['name'];

const PILLAR_ICON_SRC = {
  Research: `${BASE_PATH}/landing-images/ecosystem-icons/Research.png`,
  Innovation: `${BASE_PATH}/landing-images/ecosystem-icons/Innovation.png`,
  Entrepreneurship: `${BASE_PATH}/landing-images/ecosystem-icons/Entrepreneurship.png`,
  Mentorship: `${BASE_PATH}/landing-images/ecosystem-icons/Mentorship.png`,
  Infrastructure: `${BASE_PATH}/landing-images/ecosystem-icons/Infrastructure.png`,
  Employment: `${BASE_PATH}/landing-images/ecosystem-icons/Employment.png`,
  Funding: `${BASE_PATH}/landing-images/ecosystem-icons/Funding.png`,
} as const satisfies Record<PillarName, string>;

const LOGO_SRC = `${BASE_PATH}/india-map-hero/logo-hub.png`;

const ORBITS = [
  {
    name: 'Inner Ring',
    rxFactor: 0.24,
    ryFactor: 0.135,
    tiltDeg: -12,
    stroke: 'rgba(56, 189, 248, 0.42)',
    glow: 'rgba(56, 189, 248, 0.9)',
    trailColor: [56, 189, 248],
    lightStroke: 'rgba(2, 132, 199, 0.82)',
    lightGlow: 'rgba(2, 132, 199, 0.95)',
    lightTrailColor: [2, 132, 199],
    particleSpeed: 0.18,
  },
  {
    name: 'Saturn Ring',
    rxFactor: 0.35,
    ryFactor: 0.2,
    tiltDeg: -8,
    stroke: 'rgba(233, 195, 73, 0.44)',
    glow: 'rgba(233, 195, 73, 0.9)',
    trailColor: [233, 195, 73],
    lightStroke: 'rgba(161, 98, 7, 0.82)',
    lightGlow: 'rgba(161, 98, 7, 0.95)',
    lightTrailColor: [161, 98, 7],
    particleSpeed: 0.11,
  },
  {
    name: 'Outer Ring',
    rxFactor: 0.45,
    ryFactor: 0.265,
    tiltDeg: -6,
    stroke: 'rgba(160, 120, 255, 0.34)',
    glow: 'rgba(160, 120, 255, 0.85)',
    trailColor: [160, 120, 255],
    lightStroke: 'rgba(109, 40, 217, 0.8)',
    lightGlow: 'rgba(109, 40, 217, 0.92)',
    lightTrailColor: [109, 40, 217],
    particleSpeed: 0.06,
  },
] as const;

type OrbitDefinition = (typeof ORBITS)[number];

const PHASE_STEP = (Math.PI * 2) / 7;
const START_ANGLE = 0.25;
const NODE_SPEED = 0.12;

const GLOBE_LINES: Array<Array<[number, number, number]>> = [];
for (let index = 0; index < 6; index += 1) {
  const longitude = (index * Math.PI) / 6;
  GLOBE_LINES.push(Array.from({ length: 65 }, (_, step) => {
    const angle = (step / 64) * Math.PI * 2;
    return [
      Math.sin(angle) * Math.cos(longitude),
      Math.cos(angle),
      Math.sin(angle) * Math.sin(longitude),
    ];
  }));
}
for (const latitude of [-60, -30, 0, 30, 60]) {
  const radians = (latitude * Math.PI) / 180;
  GLOBE_LINES.push(Array.from({ length: 65 }, (_, step) => {
    const angle = (step / 64) * Math.PI * 2;
    return [
      Math.cos(radians) * Math.cos(angle),
      Math.sin(radians),
      Math.cos(radians) * Math.sin(angle),
    ];
  }));
}

const ORBITAL_PILLARS = [
  {
    id: 'innovation',
    name: 'Innovation',
    orbitIndex: 0,
    initialAngle: START_ANGLE,
    description: 'Breakthrough ideation, venture prototyping, and emerging technology incubation.',
  },
  {
    id: 'funding',
    name: 'Funding',
    orbitIndex: 1,
    initialAngle: START_ANGLE + PHASE_STEP,
    description: 'Seed grants, venture capital access, and non-dilutive innovation financing.',
  },
  {
    id: 'infrastructure',
    name: 'Infrastructure',
    orbitIndex: 2,
    initialAngle: START_ANGLE + PHASE_STEP * 2,
    description: 'Shared labs, compute clusters, maker spaces, and enterprise testbeds.',
  },
  {
    id: 'research',
    name: 'Research',
    orbitIndex: 0,
    initialAngle: START_ANGLE + PHASE_STEP * 3,
    description: 'Applied R&D, academic-industry collaboration, and intellectual property translation.',
  },
  {
    id: 'entrepreneurship',
    name: 'Entrepreneurship',
    orbitIndex: 1,
    initialAngle: START_ANGLE + PHASE_STEP * 4,
    description: 'Founder acceleration, venture building, and market-entry launchpads.',
  },
  {
    id: 'employment',
    name: 'Employment',
    orbitIndex: 2,
    initialAngle: START_ANGLE + PHASE_STEP * 5,
    description: 'High-skill talent pipelines, fellowships, and innovation-driven career growth.',
  },
  {
    id: 'mentorship',
    name: 'Mentorship',
    orbitIndex: 1,
    initialAngle: START_ANGLE + PHASE_STEP * 6,
    description: 'Executive guidance, domain experts, and peer founder advisory networks.',
  },
] as const satisfies ReadonlyArray<{
  id: string;
  name: PillarName;
  orbitIndex: number;
  initialAngle: number;
  description: string;
}>;

type OrbitalPillar = (typeof ORBITAL_PILLARS)[number];

type RingGeometry = {
  definition: OrbitDefinition;
  rx: number;
  ry: number;
  tilt: number;
};

type OrbitalPoint = {
  x: number;
  y: number;
  depth: number;
};

type Star = {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  pulseSpeed: number;
  phase: number;
  tone: number;
};

type RingParticle = {
  orbitIndex: number;
  angle: number;
  speedOffset: number;
  size: number;
};

type LabelSide = 'top' | 'bottom' | 'left' | 'right';

type LabelBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function getLabelBox(
  centerX: number,
  centerY: number,
  nodeRadius: number,
  width: number,
  height: number,
  gap: number,
  side: LabelSide,
): LabelBox {
  if (side === 'left') {
    const left = centerX - nodeRadius - gap - width;
    const top = centerY - height / 2;
    return { left, top, right: left + width, bottom: top + height };
  }

  if (side === 'right') {
    const left = centerX + nodeRadius + gap;
    const top = centerY - height / 2;
    return { left, top, right: left + width, bottom: top + height };
  }

  const left = centerX - width / 2;
  const top = side === 'top'
    ? centerY - nodeRadius - gap - height
    : centerY + nodeRadius + gap;

  return { left, top, right: left + width, bottom: top + height };
}

function getRectOverlapArea(a: LabelBox, b: LabelBox) {
  return (
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  );
}

function getCircleRectPenalty(
  centerX: number,
  centerY: number,
  radius: number,
  box: LabelBox,
) {
  const nearestX = Math.max(box.left, Math.min(centerX, box.right));
  const nearestY = Math.max(box.top, Math.min(centerY, box.bottom));
  const distance = Math.hypot(nearestX - centerX, nearestY - centerY);
  return distance < radius ? (radius - distance + 1) * 260 : 0;
}

function getLabelPenalty(
  box: LabelBox,
  stageWidth: number,
  stageHeight: number,
  coreX: number,
  coreY: number,
  coreRadius: number,
  nodePositions: ReadonlyArray<{ x: number; y: number; radius: number }>,
  labelBoxes: ReadonlyArray<LabelBox>,
  selfIndex: number,
  coreWeight = 1,
  nodeAsRect = false,
) {
  const outsideWidth = Math.max(0, 4 - box.left) + Math.max(0, box.right - (stageWidth - 4));
  const outsideHeight = Math.max(0, 4 - box.top) + Math.max(0, box.bottom - (stageHeight - 4));
  let penalty = (outsideWidth + outsideHeight) * 1200;

  penalty += getCircleRectPenalty(coreX, coreY, coreRadius, box) * coreWeight;

  nodePositions.forEach((node, index) => {
    if (index === selfIndex) return;

    if (nodeAsRect) {
      const nodePadding = 1.5;
      const nodeBox = {
        left: node.x - node.radius - nodePadding,
        top: node.y - node.radius - nodePadding,
        right: node.x + node.radius + nodePadding,
        bottom: node.y + node.radius + nodePadding,
      };
      penalty += getRectOverlapArea(box, nodeBox) * 260;
      return;
    }

    penalty += getCircleRectPenalty(node.x, node.y, node.radius, box);
  });

  labelBoxes.forEach((otherBox, index) => {
    if (index === selfIndex) return;
    penalty += getRectOverlapArea(box, otherBox) * 320;
  });

  return penalty;
}

function getOrbitPoint(ring: RingGeometry, angle: number, cx: number, cy: number): OrbitalPoint {
  const localX = ring.rx * Math.cos(angle);
  const localY = ring.ry * Math.sin(angle);
  const x = cx + localX * Math.cos(ring.tilt) - localY * Math.sin(ring.tilt);
  const y = cy + localX * Math.sin(ring.tilt) + localY * Math.cos(ring.tilt);

  return { x, y, depth: Math.sin(angle) };
}

function buildRingGeometry(
  width: number,
  height: number,
  coreRadius: number,
  nodeRadius: number,
  maxLabelWidth: number,
  maxLabelHeight: number,
  isMobileLayout: boolean,
): RingGeometry[] {
  const baseSpan = Math.min(width, height * 1.38);

  if (isMobileLayout) {
    const targetRx = ORBITS.map((orbit) => baseSpan * orbit.rxFactor);
    const targetRy = ORBITS.map((orbit) => baseSpan * orbit.ryFactor);
    const maxRx = Math.max(width / 2 - nodeRadius - 6, coreRadius + nodeRadius + 10);
    const maxRy = Math.max(height / 2 - nodeRadius - maxLabelHeight - 10, coreRadius + nodeRadius + 10);
    const compositionScale = Math.min(1, maxRx / targetRx[2], maxRy / targetRy[2]);

    return ORBITS.map((definition, index) => ({
      definition,
      rx: targetRx[index] * compositionScale,
      ry: targetRy[index] * compositionScale,
      tilt: (definition.tiltDeg * Math.PI) / 180,
    }));
  }

  const verticalBoost = width < 420 ? 2.2 : width < 700 ? 1.25 : 1;
  const maxRx = Math.max(width / 2 - maxLabelWidth / 2 - 6, coreRadius + nodeRadius + 8);
  const horizontalScale = Math.min(1, maxRx / (baseSpan * ORBITS[2].rxFactor));
  const minInnerSpan = coreRadius + nodeRadius + 10;
  const targetRx = ORBITS.map((orbit) => baseSpan * orbit.rxFactor * horizontalScale);
  const innerRx = Math.max(targetRx[0], minInnerSpan);
  const middleRx = Math.max(targetRx[1], innerRx + 8);
  const outerRx = Math.max(targetRx[2], middleRx + 8);
  const fitScale = Math.min(1, maxRx / outerRx);
  const rx = [innerRx, middleRx, outerRx].map((value) => value * fitScale);
  const maxOuterRy = Math.max(height / 2 - nodeRadius - 18 - maxLabelHeight - 8, minInnerSpan);
  const targetRy = ORBITS.map((orbit) => baseSpan * orbit.ryFactor * verticalBoost);
  const verticalScale = Math.min(1, maxOuterRy / targetRy[2]);
  const scaledRy = targetRy.map((value) => value * verticalScale);
  const innerRy = Math.max(scaledRy[0], minInnerSpan);
  const middleRy = Math.max(scaledRy[1], innerRy + 10);
  const outerRy = Math.max(scaledRy[2], middleRy + 12);
  const ry = [innerRy, middleRy, outerRy];

  return ORBITS.map((definition, index) => ({
    definition,
    rx: rx[index],
    ry: ry[index],
    tilt: (definition.tiltDeg * Math.PI) / 180,
  }));
}

function drawEllipseHalf(
  context: CanvasRenderingContext2D,
  ring: RingGeometry,
  cx: number,
  cy: number,
  isFront: boolean,
  isHighlighted: boolean,
  isLightTheme: boolean,
) {
  context.save();
  context.translate(cx, cy);
  context.rotate(ring.tilt);
  context.beginPath();

  if (isFront) {
    context.ellipse(0, 0, ring.rx, ring.ry, 0, 0, Math.PI);
  } else {
    context.ellipse(0, 0, ring.rx, ring.ry, 0, Math.PI, Math.PI * 2);
  }

  const glowColor = isLightTheme ? ring.definition.lightGlow : ring.definition.glow;
  const strokeColor = isLightTheme ? ring.definition.lightStroke : ring.definition.stroke;

  if (isLightTheme) {
    context.save();
    context.globalAlpha = isFront ? 0.1 : 0.06;
    context.strokeStyle = glowColor;
    context.lineWidth = isHighlighted ? 6 : 4.5;
    context.shadowColor = glowColor;
    context.shadowBlur = isHighlighted ? 10 : 5;
    context.stroke();
    context.restore();
  }

  context.strokeStyle = isHighlighted ? glowColor : strokeColor;
  context.lineWidth = isLightTheme
    ? isHighlighted
      ? 2.5
      : isFront
        ? 2
        : 1.5
    : isHighlighted
      ? 2
      : isFront
        ? 1.4
        : 1;
  context.globalAlpha = isLightTheme ? (isFront ? 1 : 0.78) : isFront ? 1 : 0.55;
  context.stroke();

  if (ring.definition.name === 'Saturn Ring') {
    context.beginPath();
    if (isFront) {
      context.ellipse(0, 0, ring.rx * 0.94, ring.ry * 0.94, 0, 0, Math.PI);
    } else {
      context.ellipse(0, 0, ring.rx * 0.94, ring.ry * 0.94, 0, Math.PI, Math.PI * 2);
    }
    context.strokeStyle = isLightTheme ? 'rgba(161, 98, 7, 0.38)' : 'rgba(56, 189, 248, 0.16)';
    context.lineWidth = isLightTheme ? 1 : 0.8;
    context.setLineDash([4, 6]);
    context.stroke();
  }

  context.restore();
}

export default function EcosystemMap() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const globeCanvasRef = useRef<HTMLCanvasElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const orbRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const labelRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const angleRefs = useRef(ORBITAL_PILLARS.map((pillar) => pillar.initialAngle));
  const activeIdRef = useRef<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;

    const update = () => setPrefersReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const globeCanvas = globeCanvasRef.current;
    const core = coreRef.current;
    const context = canvas?.getContext('2d');
    const globeContext = globeCanvas?.getContext('2d');

    if (!stage || !canvas || !globeCanvas || !core || !context || !globeContext) return;

    const nodes = nodeRefs.current;
    const orbs = orbRefs.current;
    const labels = labelRefs.current;
    const stars: Star[] = Array.from({ length: 54 }, () => ({
      x: Math.random(),
      y: Math.random(),
      radius: Math.random() * 1.4 + 0.5,
      alpha: Math.random() * 0.5 + 0.16,
      pulseSpeed: Math.random() * 1.4 + 0.5,
      phase: Math.random() * Math.PI * 2,
      tone: Math.random(),
    }));
    const ringParticles: RingParticle[] = Array.from({ length: 21 }, (_, index) => ({
      orbitIndex: index % 3,
      angle: (index / 7) * Math.PI * 2 + Math.random() * 0.5,
      speedOffset: Math.random() * 0.08 + 0.04,
      size: Math.random() * 1.8 + 1.3,
    }));

    let width = 0;
    let height = 0;
    let cx = 0;
    let cy = 0;
    let coreRadius = 0;
    let nodeRadius = 0;
    let labelGap = 14;
    let labelSizes: Array<{ width: number; height: number }> = [];
    let labelSides: LabelSide[] = [];
    let isMobileLayout = false;
    let rings: RingGeometry[] = [];
    let frame = 0;
    let lastTime = performance.now();

    const measure = () => {
      const stageBox = stage.getBoundingClientRect();
      width = stageBox.width;
      height = stageBox.height;
      cx = width / 2;
      cy = height / 2;

      coreRadius = core.offsetWidth / 2;
      nodeRadius = Math.max(...orbs.map((orb) => orb?.offsetWidth ?? 0)) / 2;
      labelSizes = labels.map((label) => ({
        width: label?.offsetWidth ?? 0,
        height: label?.offsetHeight ?? 0,
      }));
      const maxLabelWidth = Math.max(...labelSizes.map((size) => size.width));
      const maxLabelHeight = Math.max(...labelSizes.map((size) => size.height));
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      isMobileLayout = window.matchMedia('(max-width: 639px)').matches;
      labelGap = isMobileLayout
        ? (window.innerWidth <= 380 ? 0.5 : 0.55) * rootFontSize
        : (width <= 380 ? 0.8 : 0.9) * rootFontSize;

      rings = buildRingGeometry(
        width,
        height,
        coreRadius,
        nodeRadius,
        maxLabelWidth,
        maxLabelHeight,
        isMobileLayout,
      );

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      globeCanvas.width = Math.floor(core.offsetWidth * dpr);
      globeCanvas.height = Math.floor(core.offsetHeight * dpr);
      globeContext.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const render = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const visualTime = prefersReducedMotion ? 0 : now / 1000;
      const themeRoot = stage.closest('.landing-theme');
      const isLightTheme = themeRoot?.getAttribute('data-landing-theme') !== 'dark';

      const globeSize = coreRadius * 2;
      globeContext.clearRect(0, 0, globeSize, globeSize);
      globeContext.lineWidth = Math.max(0.55, globeSize / 240);
      globeContext.strokeStyle = 'rgba(86, 190, 255, 0.43)';
      const rotation = visualTime * 0.12;
      const sinRotation = Math.sin(rotation);
      const cosRotation = Math.cos(rotation);
      const sinTilt = Math.sin(0.24);
      const cosTilt = Math.cos(0.24);
      GLOBE_LINES.forEach((line) => {
        globeContext.beginPath();
        let visible = false;
        for (const [x, y, z] of line) {
          const rotatedX = x * cosRotation + z * sinRotation;
          const rotatedZ = z * cosRotation - x * sinRotation;
          const projectedY = y * cosTilt - rotatedZ * sinTilt;
          const depth = y * sinTilt + rotatedZ * cosTilt;
          if (depth >= 0) {
            const px = coreRadius + rotatedX * coreRadius * 0.96;
            const py = coreRadius + projectedY * coreRadius * 0.96;
            if (visible) globeContext.lineTo(px, py);
            else globeContext.moveTo(px, py);
            visible = true;
          } else {
            visible = false;
          }
        }
        globeContext.stroke();
      });

      if (!prefersReducedMotion) {
        angleRefs.current = angleRefs.current.map((angle) => (angle + NODE_SPEED * delta) % (Math.PI * 2));
        ringParticles.forEach((particle) => {
          const orbit = ORBITS[particle.orbitIndex];
          particle.angle =
            (particle.angle + (orbit.particleSpeed + particle.speedOffset) * delta) % (Math.PI * 2);
        });
      }

      context.clearRect(0, 0, width, height);

      stars.forEach((star) => {
        const pulse = 0.65 + 0.35 * Math.sin(visualTime * star.pulseSpeed + star.phase);
        const tint = isLightTheme
          ? star.tone > 0.78
            ? '124, 58, 237'
            : star.tone > 0.48
              ? '167, 139, 250'
              : '148, 163, 184'
          : star.tone > 0.65
            ? '233, 195, 73'
            : '180, 197, 255';
        const alpha = isLightTheme ? Math.min(0.78, star.alpha * pulse + 0.14) : star.alpha * pulse;

        context.fillStyle = `rgba(${tint}, ${alpha.toFixed(3)})`;
        context.beginPath();
        context.arc(star.x * width, star.y * height, star.radius, 0, Math.PI * 2);
        context.fill();
      });

      const active = ORBITAL_PILLARS.find((pillar) => pillar.id === activeIdRef.current);
      rings.forEach((ring) => {
        drawEllipseHalf(
          context,
          ring,
          cx,
          cy,
          false,
          active?.orbitIndex === rings.indexOf(ring),
          isLightTheme,
        );
      });

      const positions = ORBITAL_PILLARS.map((pillar, index) => {
        const ring = rings[pillar.orbitIndex];
        const angle = angleRefs.current[index];
        const point = getOrbitPoint(ring, angle, cx, cy);
        return { pillar, ring, angle, ...point };
      });

      positions.forEach(({ pillar, ring, x, y }) => {
        const isActive = pillar.id === activeIdRef.current;
        const gradient = context.createLinearGradient(cx, cy, x, y);
        const [red, green, blue] = isLightTheme
          ? ring.definition.lightTrailColor
          : ring.definition.trailColor;

        gradient.addColorStop(
          0,
          `rgba(${isLightTheme ? '161, 98, 7' : '233, 195, 73'}, ${isActive ? (isLightTheme ? 0.55 : 0.5) : isLightTheme ? 0.28 : 0.14})`,
        );
        gradient.addColorStop(
          1,
          `rgba(${red}, ${green}, ${blue}, ${isActive ? (isLightTheme ? 0.82 : 0.65) : isLightTheme ? 0.4 : 0.16})`,
        );
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(x, y);
        context.strokeStyle = gradient;
        context.lineWidth = isActive ? (isLightTheme ? 1.9 : 1.6) : isLightTheme ? 1.15 : 0.85;
        context.setLineDash(isActive ? [] : [3, 5]);
        context.stroke();
        context.setLineDash([]);
      });

      positions.forEach(({ ring, angle }) => {
        const [red, green, blue] = isLightTheme
          ? ring.definition.lightTrailColor
          : ring.definition.trailColor;
        const steps = 16;
        const trailArc = 0.42;

        for (let index = 0; index < steps; index += 1) {
          const fraction = index / steps;
          const start = getOrbitPoint(ring, angle - fraction * trailArc, cx, cy);
          const end = getOrbitPoint(ring, angle - (fraction + 1 / steps) * trailArc, cx, cy);
          context.beginPath();
          context.moveTo(start.x, start.y);
          context.lineTo(end.x, end.y);
          context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${((1 - fraction) * (isLightTheme ? 0.78 : 0.58)).toFixed(3)})`;
          context.lineWidth = (1 - fraction) * (isLightTheme ? 3.6 : 3.2) + (isLightTheme ? 0.9 : 0.6);
          context.lineCap = 'round';
          context.stroke();
        }
      });

      ringParticles.forEach((particle) => {
        const ring = rings[particle.orbitIndex];
        const point = getOrbitPoint(ring, particle.angle, cx, cy);
        const [red, green, blue] = isLightTheme
          ? ring.definition.lightTrailColor
          : ring.definition.trailColor;

        if (isLightTheme) {
          context.save();
          context.globalAlpha = point.depth > 0 ? 0.2 : 0.12;
          context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
          context.beginPath();
          context.arc(point.x, point.y, particle.size * 2.1, 0, Math.PI * 2);
          context.fill();
          context.restore();
        }

        context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${point.depth > 0 ? (isLightTheme ? 0.95 : 0.85) : isLightTheme ? 0.68 : 0.45})`;
        context.beginPath();
        context.arc(point.x, point.y, particle.size * (isLightTheme ? 1.15 : 1), 0, Math.PI * 2);
        context.fill();
      });

      rings.forEach((ring) => {
        drawEllipseHalf(
          context,
          ring,
          cx,
          cy,
          true,
          active?.orbitIndex === rings.indexOf(ring),
          isLightTheme,
        );
      });

      const nodePositions = positions.map(({ x, y, depth }) => {
        const scale = 0.96 + depth * 0.1;
        return { x, y, radius: nodeRadius * scale, scale };
      });
      const sizes = positions.map((_, index) => labelSizes[index] ?? { width: 0, height: 0 });
      const mobileLayout = isMobileLayout;
      const sides: LabelSide[] = positions.map((position, index) => {
        const previousSide = labelSides[index];

        if (!mobileLayout) {
          return previousSide === 'top' || previousSide === 'bottom'
            ? previousSide
            : position.y < cy - 4
              ? 'top'
              : 'bottom';
        }

        if (previousSide) return previousSide;

        const dx = position.x - cx;
        const dy = position.y - cy;
        if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
        return dy < 0 ? 'top' : 'bottom';
      });
      const getMobileLabelBox = (
        position: OrbitalPoint,
        index: number,
        side: LabelSide,
        offset = 0,
        perpendicularOffset = 0,
      ) => {
        const { radius, scale } = nodePositions[index];
        const labelWidth = sizes[index].width * scale;
        const labelHeight = sizes[index].height * scale;
        const box = getLabelBox(
          position.x,
          position.y,
          radius,
          labelWidth,
          labelHeight,
          labelGap * scale,
          side,
        );

        if (mobileLayout && (side === 'top' || side === 'bottom')) {
          const left = Math.max(4, Math.min(box.left + offset, width - 4 - labelWidth));
          const top = Math.max(4, Math.min(box.top + perpendicularOffset, height - 4 - labelHeight));
          return { ...box, left, right: left + labelWidth, top, bottom: top + labelHeight };
        }

        if (mobileLayout && (side === 'left' || side === 'right')) {
          const top = Math.max(4, Math.min(box.top + offset, height - 4 - labelHeight));
          return { ...box, top, bottom: top + labelHeight };
        }

        return box;
      };
      const labelBoxes = positions.map((position, index) => getMobileLabelBox(position, index, sides[index]));

      if (mobileLayout) {
        const candidateSides: LabelSide[] = ['top', 'bottom', 'left', 'right'];

        for (let pass = 0; pass < 24; pass += 1) {
          positions.forEach((position, index) => {
            let bestSide = sides[index];
            let bestBox = labelBoxes[index];
            let bestPenalty = getLabelPenalty(
              bestBox,
              width,
              height,
              cx,
              cy,
              coreRadius,
              nodePositions,
              labelBoxes,
              index,
              200,
              true,
            );

            const { scale } = nodePositions[index];
            const labelWidth = sizes[index].width * scale;
            const labelHeight = sizes[index].height * scale;
            candidateSides.forEach((side) => {
              const offsetSpan = side === 'top' || side === 'bottom' ? labelWidth : labelHeight;
              const offsets = [0, -0.45 * offsetSpan, 0.45 * offsetSpan, -0.22 * offsetSpan, 0.22 * offsetSpan];
              const towardNodeOffset = Math.max(0, labelGap * scale - 2);
              const perpendicularOffsets = side === 'top'
                ? [0, -8, -14, towardNodeOffset]
                : side === 'bottom'
                  ? [0, 8, 14, -towardNodeOffset]
                  : [0];

              offsets.forEach((offset) => {
                perpendicularOffsets.forEach((perpendicularOffset) => {
                  const candidateBox = getMobileLabelBox(
                    position,
                    index,
                    side,
                    offset,
                    perpendicularOffset,
                  );
                  const penalty = getLabelPenalty(
                    candidateBox,
                    width,
                    height,
                    cx,
                    cy,
                    coreRadius,
                    nodePositions,
                    labelBoxes,
                    index,
                    200,
                    true,
                  );
                  if (penalty < bestPenalty - 1) {
                    bestSide = side;
                    bestBox = candidateBox;
                    bestPenalty = penalty;
                  }
                });
              });
            });

            sides[index] = bestSide;
            labelBoxes[index] = bestBox;
          });
        }
      } else {
        for (let pass = 0; pass < 4; pass += 1) {
          positions.forEach((position, index) => {
            const { radius, scale } = nodePositions[index];
            const widthAtScale = sizes[index].width * scale;
            const heightAtScale = sizes[index].height * scale;
            const gapAtScale = labelGap * scale;
            const currentPenalty = getLabelPenalty(
              labelBoxes[index],
              width,
              height,
              cx,
              cy,
              coreRadius,
              nodePositions,
              labelBoxes,
              index,
            );
            const topBox = getLabelBox(position.x, position.y, radius, widthAtScale, heightAtScale, gapAtScale, 'top');
            const bottomBox = getLabelBox(
              position.x,
              position.y,
              radius,
              widthAtScale,
              heightAtScale,
              gapAtScale,
              'bottom',
            );
            const topPenalty = getLabelPenalty(
              topBox,
              width,
              height,
              cx,
              cy,
              coreRadius,
              nodePositions,
              labelBoxes,
              index,
            );
            const bottomPenalty = getLabelPenalty(
              bottomBox,
              width,
              height,
              cx,
              cy,
              coreRadius,
              nodePositions,
              labelBoxes,
              index,
            );

            if (topPenalty < currentPenalty - 24 && topPenalty <= bottomPenalty) {
              sides[index] = 'top';
              labelBoxes[index] = topBox;
            } else if (bottomPenalty < currentPenalty - 24) {
              sides[index] = 'bottom';
              labelBoxes[index] = bottomBox;
            }
          });
        }
      }
      labelSides = sides;

      positions.forEach(({ pillar, x, y, depth }, index) => {
        const element = nodes[index];
        if (!element) return;

        const isActive = pillar.id === activeIdRef.current;
        const { scale } = nodePositions[index];
        const opacity = 0.84 + (depth + 1) * 0.08;

        element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
        element.style.opacity = opacity.toFixed(3);
        element.style.zIndex = String(isActive ? 10 : depth >= 0 ? 6 : 2);
        element.dataset.labelSide = sides[index];

        const labelWidth = sizes[index].width * scale;
        const labelHeight = sizes[index].height * scale;
        const baseLabelBox = getLabelBox(
          x,
          y,
          nodePositions[index].radius,
          labelWidth,
          labelHeight,
          labelGap * scale,
          sides[index],
        );
        const labelShiftX = (labelBoxes[index].left - baseLabelBox.left) / scale;
        const labelShiftY = (labelBoxes[index].top - baseLabelBox.top) / scale;
        element.style.setProperty('--ihub-orbital-label-shift-x', `${labelShiftX.toFixed(1)}px`);
        element.style.setProperty('--ihub-orbital-label-shift-y', `${labelShiftY.toFixed(1)}px`);
      });

      stage.dataset.ready = 'true';
      frame = window.requestAnimationFrame(render);
    };

    measure();
    frame = window.requestAnimationFrame(render);

    const resizeObserver = new ResizeObserver(() => {
      measure();
    });
    resizeObserver.observe(stage);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
    };
  }, [prefersReducedMotion]);

  return (
    <div className="ihub-orbital-universe">
      <header className="ihub-orbital-header">
        <h2 className="ihub-orbital-title">One platform. Complete innovation ecosystem.</h2>
        <p className="ihub-orbital-description">
          Seven pillars on a single network, from the first project to a funded venture. Connect,
          collaborate, create.
        </p>
      </header>

      <div ref={stageRef} className="ihub-orbital-stage" data-ready="false">
        <canvas ref={canvasRef} className="ihub-orbital-canvas" aria-hidden="true" />

        <div className="ihub-orbital-core-wrap">
          <div className="ihub-orbital-core-ring" aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          <div ref={coreRef} className="ihub-orbital-core">
            <canvas ref={globeCanvasRef} className="ihub-orbital-core-grid" aria-hidden="true" />
            <img
              className="ihub-orbital-core-logo"
              src={LOGO_SRC}
              alt=""
              width={495}
              height={225}
              decoding="async"
            />
          </div>
        </div>

        <div className="ihub-orbital-nodes">
          {ORBITAL_PILLARS.map((pillar, index) => {
            const isActive = activeId === pillar.id;
            const orbit = ORBITS[pillar.orbitIndex];

            return (
              <button
                key={pillar.id}
                ref={(element) => {
                  nodeRefs.current[index] = element;
                }}
                type="button"
                className={`ihub-orbital-node${isActive ? ' is-active' : ''}`}
                aria-label={`${pillar.name} pillar`}
                aria-pressed={isActive}
                onPointerEnter={() => setActiveId(pillar.id)}
                onFocus={() => setActiveId(pillar.id)}
                onClick={() => setActiveId(pillar.id)}
              >
                <span
                  ref={(element) => {
                    orbRefs.current[index] = element;
                  }}
                  className="ihub-orbital-orb"
                  style={{ '--ihub-orbital-accent': `rgb(${orbit.trailColor.join(', ')})` } as CSSProperties}
                >
                  <img
                    className="ihub-orbital-icon"
                    src={PILLAR_ICON_SRC[pillar.name]}
                    alt=""
                    width={512}
                    height={512}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                <span
                  ref={(element) => {
                    labelRefs.current[index] = element;
                  }}
                  className="ihub-orbital-label"
                >
                  {pillar.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

    </div>
  );
}
