'use client';

import { useEffect, useRef } from 'react';
import { LANDING_THEME_ROOT_ID } from './landingTheme';

type PillarName = 'connect' | 'collaborate' | 'create';
type Star = {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  alpha: number;
  pulseSpeed: number;
  pulseOffset: number;
  color: string;
};

function isPillarName(value: string | undefined): value is PillarName {
  return value === 'connect' || value === 'collaborate' || value === 'create';
}

export default function InnovationCycle() {
  const sectionRef = useRef<HTMLElement>(null);
  const threeStageRef = useRef<HTMLDivElement>(null);
  const starsCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const threeStage = threeStageRef.current;
    const starsCanvas = starsCanvasRef.current;
    if (!section || !threeStage || !starsCanvas) return;
    if (typeof window.WebGLRenderingContext === 'undefined') return;

    const sectionElement = section;
    const threeStageElement = threeStage;
    const starsCanvasElement = starsCanvas;
    let disposed = false;
    let cleanupScene: (() => void) | undefined;

    void (async () => {
      const THREE = await import('three');
      if (disposed) return;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      } catch (error) {
        console.error('Sovereign Triad WebGL initialization failed:', error);
        return;
      }

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
      camera.position.set(0, 0, 9.5);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.setAttribute('aria-label', 'Interactive 3D letter C; drag to rotate');
      threeStageElement.appendChild(renderer.domElement);

      const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
      const keyLight = new THREE.DirectionalLight(0xf97316, 2.5);
      keyLight.position.set(5, 5, 6);
      const blueLight = new THREE.PointLight(0x3b82f6, 3, 20);
      blueLight.position.set(3, 4, 3);
      const purpleLight = new THREE.PointLight(0xa855f7, 2.5, 20);
      purpleLight.position.set(-4, 0, 3);
      const orangeLight = new THREE.PointLight(0xf97316, 3, 20);
      orangeLight.position.set(3, -4, 3);
      const rimLight = new THREE.DirectionalLight(0xffffff, 1.2);
      rimLight.position.set(-5, -5, -4);
      scene.add(ambientLight, keyLight, blueLight, purpleLight, orangeLight, rimLight);

      const outerRadius = 3.2;
      const innerRadius = 2.0;
      const startAngle = 0.85;
      const endAngle = Math.PI * 2 - 0.85;
      const cShape = new THREE.Shape();
      cShape.absarc(0, 0, outerRadius, startAngle, endAngle, false);
      cShape.lineTo(Math.cos(endAngle) * innerRadius, Math.sin(endAngle) * innerRadius);
      cShape.absarc(0, 0, innerRadius, endAngle, startAngle, true);
      cShape.lineTo(Math.cos(startAngle) * outerRadius, Math.sin(startAngle) * outerRadius);

      const cGeometry = new THREE.ExtrudeGeometry(cShape, {
        steps: 2,
        depth: 0.9,
        bevelEnabled: true,
        bevelThickness: 0.22,
        bevelSize: 0.18,
        bevelOffset: 0,
        bevelSegments: 8,
      });
      cGeometry.center();
      const cMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x1e293b,
        emissive: 0x0a101f,
        metalness: 0.15,
        roughness: 0.22,
        transmission: 0.65,
        ior: 1.52,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        reflectivity: 0.9,
        transparent: true,
        opacity: 0.95,
      });
      const mainGroup = new THREE.Group();
      mainGroup.add(new THREE.Mesh(cGeometry, cMaterial));
      scene.add(mainGroup);

      const nodeGeometry = new THREE.SphereGeometry(0.24, 32, 32);
      const blueMaterial = new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: 0x3b82f6,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      const purpleMaterial = new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0xa855f7,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      const orangeMaterial = new THREE.MeshStandardMaterial({
        color: 0xfb923c,
        emissive: 0xf97316,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      const nodeConnect = new THREE.Mesh(nodeGeometry, blueMaterial);
      nodeConnect.position.set(
        Math.cos(startAngle + 0.1) * 2.6,
        Math.sin(startAngle + 0.1) * 2.6,
        0.6,
      );
      const nodeCollaborate = new THREE.Mesh(nodeGeometry, purpleMaterial);
      nodeCollaborate.position.set(-2.6, 0, 0.6);
      const nodeCreate = new THREE.Mesh(nodeGeometry, orangeMaterial);
      nodeCreate.position.set(
        Math.cos(endAngle - 0.1) * 2.6,
        Math.sin(endAngle - 0.1) * 2.6,
        0.6,
      );
      mainGroup.add(nodeConnect, nodeCollaborate, nodeCreate);

      const dustCount = 180;
      const dustPositions = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const radius = 2.4 + (Math.random() - 0.5) * 2.2;
        dustPositions[i * 3] = Math.cos(theta) * radius;
        dustPositions[i * 3 + 1] = Math.sin(theta) * radius;
        dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 1.5;
      }
      const dustGeometry = new THREE.BufferGeometry();
      dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      const dustMaterial = new THREE.PointsMaterial({
        color: 0xf97316,
        size: 0.04,
        transparent: true,
        opacity: 0.6,
      });
      const dustCloud = new THREE.Points(dustGeometry, dustMaterial);
      mainGroup.add(dustCloud);

      const starContext = starsCanvasElement.getContext('2d');
      if (!starContext) {
        console.error('Sovereign Triad starfield could not initialize its 2D canvas.');
      }
      const stars: Star[] = [];
      let starWidth = 0;
      let starHeight = 0;
      let starPixelRatio = 1;
      let isDragging = false;
      let activePointerId: number | null = null;
      let previousPointer = { x: 0, y: 0 };
      let targetRotationY = 0.25;
      let targetRotationX = 0.15;
      let frameId = 0;
      let isVisible = false;
      let disposedScene = false;
      let resizeObserver: ResizeObserver | null = null;
      let intersectionObserver: IntersectionObserver | null = null;
      let themeObserver: MutationObserver | null = null;
      const clock = new THREE.Clock();
      const motionQuery =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null;
      let prefersReducedMotion = motionQuery?.matches ?? false;

      function isDarkTheme() {
        const landingRoot = document.getElementById(LANDING_THEME_ROOT_ID);
        return (
          landingRoot?.getAttribute('data-landing-theme') === 'dark' ||
          document.documentElement.classList.contains('dark')
        );
      }

      function syncTriadTheme() {
        const isDark = isDarkTheme();
        cMaterial.color.setHex(0x1e293b);
        cMaterial.emissive.setHex(isDark ? 0x0a101f : 0x0f172a);
        cMaterial.transmission = isDark ? 0.65 : 0.05;
        cMaterial.roughness = isDark ? 0.22 : 0.3;
        cMaterial.opacity = isDark ? 0.95 : 1;
        cMaterial.needsUpdate = true;
        renderer.render(scene, camera);
      }

      function resize() {
        const rect = threeStageElement.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width));
        const height = Math.max(1, Math.round(rect.height));
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);

        const starRect = starsCanvasElement.getBoundingClientRect();
        starPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
        starWidth = Math.max(1, starRect.width);
        starHeight = Math.max(1, starRect.height);
        starsCanvasElement.width = Math.round(starWidth * starPixelRatio);
        starsCanvasElement.height = Math.round(starHeight * starPixelRatio);
        if (starContext) {
          starContext.setTransform(starPixelRatio, 0, 0, starPixelRatio, 0, 0);
        }

        stars.length = 0;
        for (let i = 0; i < 85; i++) {
          stars.push({
            x: Math.random() * starWidth,
            y: Math.random() * starHeight,
            radius: Math.random() * 1.3 + 0.3,
            vx: (Math.random() - 0.5) * 0.25,
            vy: (Math.random() - 0.5) * 0.25,
            alpha: Math.random() * 0.8 + 0.2,
            pulseSpeed: Math.random() * 0.02 + 0.005,
            pulseOffset: Math.random() * Math.PI * 2,
            color:
              Math.random() > 0.6
                ? '249,115,22'
                : Math.random() > 0.5
                  ? '59,130,246'
                  : '255,255,255',
          });
        }
        renderer.render(scene, camera);
      }

      function drawStars(now: number) {
        if (!starContext) return;
        starContext.clearRect(0, 0, starWidth, starHeight);
        for (const star of stars) {
          star.x += star.vx;
          star.y += star.vy;
          if (star.x < 0) star.x = starWidth;
          if (star.x > starWidth) star.x = 0;
          if (star.y < 0) star.y = starHeight;
          if (star.y > starHeight) star.y = 0;
          const alpha = Math.max(
            0.15,
            star.alpha *
              (0.5 +
                0.5 *
                  Math.sin(now * 0.002 * star.pulseSpeed * 30 + star.pulseOffset)),
          );
          starContext.beginPath();
          starContext.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
          starContext.fillStyle = `rgba(${star.color},${alpha})`;
          starContext.shadowBlur = star.radius > 1 ? 6 : 2;
          starContext.shadowColor = `rgba(${star.color},0.8)`;
          starContext.fill();
        }
        starContext.shadowBlur = 0;
      }

      function animate(now: number) {
        if (disposedScene || !isVisible || prefersReducedMotion) {
          frameId = 0;
          return;
        }
        frameId = window.requestAnimationFrame(animate);
        const elapsedTime = clock.getElapsedTime();
        mainGroup.rotation.y += (targetRotationY - mainGroup.rotation.y) * 0.06;
        mainGroup.rotation.x += (targetRotationX - mainGroup.rotation.x) * 0.06;
        mainGroup.position.y = Math.sin(elapsedTime * 1.5) * 0.12;
        const pulse = 1 + Math.sin(elapsedTime * 3) * 0.3;
        nodeConnect.scale.setScalar(pulse);
        nodeCollaborate.scale.setScalar(pulse);
        nodeCreate.scale.setScalar(pulse);
        dustCloud.rotation.z = elapsedTime * 0.12;
        renderer.render(scene, camera);
        drawStars(now);
      }

      function setVisible(visible: boolean) {
        isVisible = visible;
        if (prefersReducedMotion) {
          if (isVisible && !disposedScene) {
            mainGroup.rotation.x = targetRotationX;
            mainGroup.rotation.y = targetRotationY;
            renderer.render(scene, camera);
            drawStars(performance.now());
          }
          sectionElement.dataset.animationState = isVisible ? 'reduced' : 'paused';
          return;
        }
        if (isVisible && !frameId && !disposedScene) {
          clock.start();
          frameId = window.requestAnimationFrame(animate);
          sectionElement.dataset.animationState = 'running';
        } else if (!isVisible && frameId) {
          window.cancelAnimationFrame(frameId);
          frameId = 0;
          sectionElement.dataset.animationState = 'paused';
        }
      }

      function handleMotionChange(event: MediaQueryListEvent) {
        prefersReducedMotion = event.matches;
        if (prefersReducedMotion) {
          if (frameId) {
            window.cancelAnimationFrame(frameId);
            frameId = 0;
          }
          setVisible(isVisible);
        } else {
          setVisible(isVisible);
        }
      }

      function updateRotationState() {
        sectionElement.dataset.rotationX = targetRotationX.toFixed(3);
        sectionElement.dataset.rotationY = targetRotationY.toFixed(3);
      }

      function handlePointerDown(event: PointerEvent) {
        if (event.button !== undefined && event.button !== 0) return;
        isDragging = true;
        activePointerId = event.pointerId;
        previousPointer = { x: event.clientX, y: event.clientY };
        if (event.cancelable) event.preventDefault();
      }

      function handlePointerMove(event: PointerEvent) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (isDragging && event.pointerId === activePointerId) {
          const deltaX = event.clientX - previousPointer.x;
          const deltaY = event.clientY - previousPointer.y;
          const sensitivity = event.pointerType === 'touch' ? 0.015 : 0.012;
          targetRotationY += deltaX * sensitivity;
          targetRotationX += deltaY * sensitivity;
          previousPointer = { x: event.clientX, y: event.clientY };
          updateRotationState();
        } else if (!isDragging && event.pointerType === 'mouse' && rect.width) {
          const normX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          const normY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
          if (Math.abs(normX) <= 1.5 && Math.abs(normY) <= 1.5) {
            targetRotationY = normX * 0.45;
            targetRotationX = -normY * 0.35;
          }
        }
        if (prefersReducedMotion && isVisible) {
          mainGroup.rotation.x = targetRotationX;
          mainGroup.rotation.y = targetRotationY;
          renderer.render(scene, camera);
        }
      }

      function handlePointerEnd(event: PointerEvent) {
        if (activePointerId !== null && event.pointerId !== activePointerId) return;
        isDragging = false;
        activePointerId = null;
      }

      function activatePillar(name: string | undefined) {
        if (!isPillarName(name)) return;
        sectionElement.querySelectorAll<HTMLElement>('[data-triad-pillar]').forEach((card) => {
          const isActive = card.dataset.triadPillar === name;
          card.classList.remove(
            'active-pillar-connect',
            'active-pillar-collaborate',
            'active-pillar-create',
          );
          card.setAttribute('aria-pressed', String(isActive));
          if (isActive) card.classList.add(`active-pillar-${name}`);
        });
        sectionElement.dataset.activePillar = name;

        if (name === 'connect') {
          targetRotationX = 0.35;
          targetRotationY = -0.4;
          blueMaterial.emissiveIntensity = 2.5;
          purpleMaterial.emissiveIntensity = 0.8;
          orangeMaterial.emissiveIntensity = 0.8;
        } else if (name === 'collaborate') {
          targetRotationX = 0;
          targetRotationY = 0.5;
          blueMaterial.emissiveIntensity = 0.8;
          purpleMaterial.emissiveIntensity = 2.5;
          orangeMaterial.emissiveIntensity = 0.8;
        } else {
          targetRotationX = -0.35;
          targetRotationY = -0.4;
          blueMaterial.emissiveIntensity = 0.8;
          purpleMaterial.emissiveIntensity = 0.8;
          orangeMaterial.emissiveIntensity = 2.5;
        }
        if (prefersReducedMotion && isVisible) {
          mainGroup.rotation.x = targetRotationX;
          mainGroup.rotation.y = targetRotationY;
          renderer.render(scene, camera);
        }
        updateRotationState();
      }

      function handleCardClick(event: Event) {
        if (!(event.target instanceof Element)) return;
        const card = event.target.closest<HTMLElement>('[data-triad-pillar]');
        if (card && sectionElement.contains(card)) activatePillar(card.dataset.triadPillar);
      }

      function handleCardKeydown(event: KeyboardEvent) {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (!(event.target instanceof Element)) return;
        const card = event.target.closest<HTMLElement>('[data-triad-pillar]');
        if (!card || !sectionElement.contains(card)) return;
        event.preventDefault();
        activatePillar(card.dataset.triadPillar);
      }

      function cleanup() {
        if (disposedScene) return;
        disposedScene = true;
        if (frameId) window.cancelAnimationFrame(frameId);
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
        themeObserver?.disconnect();
        if (motionQuery) {
          if (typeof motionQuery.removeEventListener === 'function') {
            motionQuery.removeEventListener('change', handleMotionChange);
          } else {
            motionQuery.removeListener(handleMotionChange);
          }
        }
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerEnd);
        window.removeEventListener('pointercancel', handlePointerEnd);
        window.removeEventListener('resize', resize);
        sectionElement.removeEventListener('click', handleCardClick);
        sectionElement.removeEventListener('keydown', handleCardKeydown);
        window.removeEventListener('pagehide', cleanup);
        cGeometry.dispose();
        cMaterial.dispose();
        nodeGeometry.dispose();
        blueMaterial.dispose();
        purpleMaterial.dispose();
        orangeMaterial.dispose();
        dustGeometry.dispose();
        dustMaterial.dispose();
        renderer.dispose();
        renderer.domElement.remove();
        sectionElement.dataset.animationState = 'disposed';
      }

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerEnd);
      window.addEventListener('pointercancel', handlePointerEnd);
      window.addEventListener('resize', resize);
      sectionElement.addEventListener('click', handleCardClick);
      sectionElement.addEventListener('keydown', handleCardKeydown);
      window.addEventListener('pagehide', cleanup, { once: true });
      if (motionQuery) {
        if (typeof motionQuery.addEventListener === 'function') {
          motionQuery.addEventListener('change', handleMotionChange);
        } else {
          motionQuery.addListener(handleMotionChange);
        }
      }
      resize();
      if (prefersReducedMotion) drawStars(performance.now());
      sectionElement.dataset.triadReady = 'true';
      sectionElement.dataset.activePillar = 'connect';
      updateRotationState();

      if ('ResizeObserver' in window) {
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(threeStage);
      }
      themeObserver = new MutationObserver(syncTriadTheme);
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
      const landingRoot = document.getElementById(LANDING_THEME_ROOT_ID);
      if (landingRoot) {
        themeObserver.observe(landingRoot, {
          attributes: true,
          attributeFilter: ['data-landing-theme'],
        });
      }
      syncTriadTheme();
      if ('IntersectionObserver' in window) {
        intersectionObserver = new IntersectionObserver(
          (entries) => {
            setVisible(entries.some((entry) => entry.isIntersecting));
          },
          { threshold: 0.05 },
        );
        intersectionObserver.observe(section);
      } else {
        setVisible(true);
      }

      cleanupScene = cleanup;
    })();

    return () => {
      disposed = true;
      cleanupScene?.();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="sovereign-triad"
      className="sovereign-triad relative z-10 w-full overflow-hidden border-b border-slate-200/60 bg-slate-50 text-slate-900"
    >
      <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
        <div className="glow-orb-saffron absolute left-1/2 top-1/2 h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2 blur-3xl opacity-20" />
        <div className="glow-orb-cyan absolute left-1/3 top-1/4 h-[600px] w-[600px] blur-3xl opacity-20" />
        <div className="glow-orb-purple absolute bottom-1/4 right-1/4 h-[600px] w-[600px] blur-3xl opacity-20" />
        <div
          data-triad-grid
          className="absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(rgba(100,116,139,0.7) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
      </div>
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto mb-14 max-w-3xl text-center lg:mb-20">
          <div
            data-triad-eyebrow
            className="text-base font-semibold uppercase tracking-wider sm:text-lg"
          >
            THE INNOVATION CYCLE
          </div>
          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 leading-tight sm:text-4xl lg:text-5xl">
            The{' '}
            <span className="triad-gradient-text bg-gradient-to-r bg-clip-text text-transparent from-orange-400 via-amber-300 to-emerald-400">
              3 C’s
            </span>{' '}
            of Innovation
          </h2>
          <p className="mt-4 text-slate-600 text-sm leading-relaxed sm:text-base">
            Bringing India&apos;s brightest minds, breakthrough ideas, and
            transformative resources together to turn innovation into real-world
            impact.
          </p>
        </div>

        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="relative flex flex-col items-center justify-center lg:col-span-6">
            <div className="sovereign-triad-dial relative flex items-center justify-center">
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 500 500"
                aria-hidden="true"
              >
                <circle
                  cx="250"
                  cy="250"
                  r="230"
                  fill="none"
                  stroke="rgba(100,116,139,0.18)"
                  strokeWidth="1.5"
                  strokeDasharray="4 8"
                />
                <circle
                  cx="250"
                  cy="250"
                  r="190"
                  fill="none"
                  stroke="rgba(249,115,22,0.24)"
                  strokeWidth="2"
                  strokeDasharray="12 18"
                  className="path-tracer"
                />
                <circle
                  cx="250"
                  cy="250"
                  r="140"
                  fill="none"
                  stroke="rgba(59,130,246,0.2)"
                  strokeWidth="1.5"
                />
                <g stroke="rgba(100,116,139,0.3)" strokeWidth="1.5">
                  <line x1="250" y1="12" x2="250" y2="24" />
                  <line x1="488" y1="250" x2="476" y2="250" />
                  <line x1="250" y1="488" x2="250" y2="476" />
                  <line x1="12" y1="250" x2="24" y2="250" />
                </g>
              </svg>

              <div
                data-triad-stars
                className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
                aria-hidden="true"
              >
                <canvas ref={starsCanvasRef} className="h-full w-full" />
              </div>
              <div
                ref={threeStageRef}
                data-triad-three
                className="sovereign-triad-three-stage absolute inset-0 z-10"
              />
            </div>
          </div>

          <div className="flex flex-col gap-5 lg:col-span-6">
            <div
              data-triad-pillar="connect"
              className="liquid-glass-card active-pillar-connect group relative cursor-pointer rounded-2xl p-6 transition-all duration-300 sm:p-7"
              role="button"
              tabIndex={0}
              aria-pressed="true"
            >
              <div className="pointer-events-none absolute right-0 top-0 h-36 w-36 rounded-full bg-blue-500/10 blur-2xl" />
              <div className="flex items-start gap-4">
                <div
                  className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-700 shadow-inner transition-colors group-hover:bg-blue-500/20"
                  aria-hidden="true"
                >
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
                    />
                  </svg>
                </div>
                <div className="flex-1">
                  <h3 className="flex items-center gap-2 text-2xl font-extrabold tracking-wide text-slate-900 transition-colors group-hover:text-blue-700">
                    CONNECT
                  </h3>
                  <p className="mt-2 text-sm font-normal leading-relaxed text-slate-600">
                    Connecting emerging innovators, research institutions,
                    industry leaders, experienced mentors, and investors to build
                    meaningful partnerships.
                  </p>
                </div>
              </div>
            </div>

            <div
              data-triad-pillar="collaborate"
              className="liquid-glass-card group relative cursor-pointer rounded-2xl p-6 transition-all duration-300 sm:p-7"
              role="button"
              tabIndex={0}
              aria-pressed="false"
            >
              <div className="pointer-events-none absolute right-0 top-0 h-36 w-36 rounded-full bg-purple-500/10 blur-2xl" />
              <div className="flex items-start gap-4">
                <div
                  className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/10 text-purple-700 shadow-inner transition-colors group-hover:bg-purple-500/20"
                  aria-hidden="true"
                >
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                    />
                  </svg>
                </div>
                <div className="flex-1">
                  <h3 className="flex items-center gap-2 text-2xl font-extrabold tracking-wide text-slate-900 transition-colors group-hover:text-purple-700">
                    COLLABORATE
                  </h3>
                  <p className="mt-2 text-sm font-normal leading-relaxed text-slate-600">
                    Uniting diverse expertise, research capabilities, and
                    resources to develop solutions for complex challenges and
                    accelerate innovation.
                  </p>
                </div>
              </div>
            </div>

            <div
              data-triad-pillar="create"
              className="liquid-glass-card group relative cursor-pointer rounded-2xl p-6 transition-all duration-300 sm:p-7"
              role="button"
              tabIndex={0}
              aria-pressed="false"
            >
              <div className="pointer-events-none absolute right-0 top-0 h-36 w-36 rounded-full bg-orange-500/10 blur-2xl" />
              <div className="flex items-start gap-4">
                <div
                  className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-600 shadow-inner transition-colors group-hover:bg-orange-500/20"
                  aria-hidden="true"
                >
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
                    />
                  </svg>
                </div>
                <div className="flex-1">
                  <h3 className="flex items-center gap-2 text-2xl font-extrabold tracking-wide text-slate-900 transition-colors group-hover:text-orange-700">
                    CREATE
                  </h3>
                  <p className="mt-2 text-sm font-normal leading-relaxed text-slate-600">
                    Supporting innovators in developing prototypes, advancing
                    technologies, and scaling breakthrough solutions into
                    market-ready outcomes.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
