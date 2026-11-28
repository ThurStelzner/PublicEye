import { useEffect, useRef } from "react";

export type ParticleEyeProps = {
  /** Caminho da imagem cujo canal alfa define a silhueta em partículas. */
  src: string;
  /** Cor de destaque (hex) misturada a alguns pontos. */
  accent?: string;
  className?: string;
  /** Disparado uma vez, quando as partículas terminam de se agrupar. */
  onAssembled?: () => void;
};

type Point = {
  /** Coordenadas normalizadas em torno do centro, faixa ~[-0.5, 0.5]. */
  nx: number;
  ny: number;
  /** Brilho herdado do alfa da imagem (0..1). */
  bright: number;
};

type Particle = Point & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  freq: number;
  amp: number;
  delay: number;
  /** 0 = branco-azulado, 1 = cor de destaque. */
  tint: number;
};

/** Resolução de amostragem da imagem para extrair os pontos do glifo. */
const SAMPLE = 240;
/** Alfa mínimo para considerar um pixel como parte do glifo. */
const ALPHA_THRESHOLD = 140;
/** Máximo de partículas (as excedentes são descartadas aleatoriamente). */
const MAX_PARTICLES = 6500;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const value = Number.parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export default function ParticleEye({
  src,
  accent = "#5ee0d0",
  className,
  onAssembled,
}: ParticleEyeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assembledRef = useRef(onAssembled);
  assembledRef.current = onAssembled;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const [ar, ag, ab] = hexToRgb(accent);
    // Alvo branco-azulado.
    const wr = 232;
    const wg = 245;
    const wb = 255;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = 0;
    let height = 0;

    let points: Point[] = [];
    let particles: Particle[] = [];
    let startedAt = 0;
    let assembled = false;
    let disposed = false;
    let raf = 0;
    let lastNow = 0;

    const pointer = { x: -1e9, y: -1e9, active: false };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const buildParticles = (now: number) => {
      const icon = Math.min(width, height) * 0.52;
      const cx = width / 2;
      const cy = height * 0.44;

      let source = points;
      if (source.length > MAX_PARTICLES) {
        // Subamostragem aleatória para manter a performance.
        const keep = MAX_PARTICLES / source.length;
        source = source.filter(() => Math.random() < keep);
      }

      particles = source.map((p) => {
        const angle = Math.random() * Math.PI * 2;
        const radius =
          icon * 0.7 + Math.random() * Math.max(width, height) * 0.45;
        return {
          ...p,
          x: reduceMotion ? cx + p.nx * icon : cx + Math.cos(angle) * radius,
          y: reduceMotion ? cy + p.ny * icon : cy + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
          size: 0.9 + Math.random() * 1.5,
          alpha: 0.35 + p.bright * 0.55 * (0.7 + Math.random() * 0.3),
          phase: Math.random() * Math.PI * 2,
          freq: 0.5 + Math.random() * 1.1,
          amp: 0.4 + Math.random() * 1.3,
          delay: reduceMotion ? 0 : 0.12 + Math.random() * 0.9,
          tint: Math.random() < 0.22 ? 0.6 + Math.random() * 0.4 : Math.random() * 0.12,
        };
      });

      startedAt = now;
    };

    const frame = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);

      if (particles.length === 0) {
        if (points.length && width > 0 && height > 0) buildParticles(now);
        else return;
      }

      const time = (now - startedAt) / 1000;
      const elapsed = lastNow === 0 ? 16.7 : now - lastNow;
      lastNow = now;
      const dt = Math.min(elapsed / 1000, 0.05);
      const step = Math.max(0.2, dt * 60);

      // Rastro sutil: em vez de limpar totalmente, escurece o quadro anterior.
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(4, 5, 10, 0.32)";
      ctx.fillRect(0, 0, width, height);

      const breathe = 1 + Math.sin(time * 0.8) * 0.012;
      const icon = Math.min(width, height) * 0.52 * breathe;
      const cx = width / 2;
      const cy = height * 0.44;
      const stiffness = 0.016;

      ctx.globalCompositeOperation = "lighter";

      for (const p of particles) {
        const tx = cx + p.nx * icon;
        const ty = cy + p.ny * icon;
        const wobX = Math.sin(time * p.freq + p.phase) * p.amp;
        const wobY = Math.cos(time * p.freq * 0.85 + p.phase) * p.amp;
        const targetX = tx + wobX;
        const targetY = ty + wobY;

        const active = time > p.delay;
        const k = active ? stiffness : stiffness * 0.25;

        let pushX = 0;
        let pushY = 0;
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const radius = 130;
          const d2 = dx * dx + dy * dy;
          if (d2 < radius * radius && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const force = (1 - d / radius) * 5;
            pushX = (dx / d) * force;
            pushY = (dy / d) * force;
          }
        }

        p.vx += (targetX - p.x) * k * step + pushX * step;
        p.vy += (targetY - p.y) * k * step + pushY * step;
        const damping = Math.pow(0.9, step);
        p.vx *= damping;
        p.vy *= damping;
        p.x += p.vx * step;
        p.y += p.vy * step;

        const r = Math.round(mix(wr, ar, p.tint));
        const g = Math.round(mix(wg, ag, p.tint));
        const b = Math.round(mix(wb, ab, p.tint));
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.alpha})`;
        const s = p.size;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }

      if (!assembled && time > 2.3) {
        assembled = true;
        assembledRef.current?.();
      }
    };

    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (disposed) return;
      const off = document.createElement("canvas");
      off.width = SAMPLE;
      off.height = SAMPLE;
      const offCtx = off.getContext("2d");
      if (!offCtx) return;
      offCtx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
      const { data } = offCtx.getImageData(0, 0, SAMPLE, SAMPLE);

      for (let y = 0; y < SAMPLE; y++) {
        for (let x = 0; x < SAMPLE; x++) {
          const alpha = data[(y * SAMPLE + x) * 4 + 3];
          if (alpha <= ALPHA_THRESHOLD) continue;
          points.push({
            nx: (x + 0.5) / SAMPLE - 0.5,
            ny: (y + 0.5) / SAMPLE - 0.5,
            bright: (alpha - ALPHA_THRESHOLD) / (255 - ALPHA_THRESHOLD),
          });
        }
      }
    };
    img.src = src;

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -1e9;
      pointer.y = -1e9;
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [src, accent]);

  return <canvas ref={canvasRef} className={className} />;
}
