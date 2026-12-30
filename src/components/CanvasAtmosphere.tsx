// Themed ambient background: drifting glows, vignette, particles, spotlight
import { memo, useEffect, useRef } from "react";
import { getTheme } from "../utils/themes";
import { getPattern, type ParticlePreset } from "../utils/patterns";

interface CanvasAtmosphereProps {
  themeId: string;
  patternId: string;
  fxEnabled: boolean;
  paused?: boolean;
  viewportMovingRef?: { current: boolean };
}

type PatternEffect =
  | "starfall"
  | "ember-storm"
  | "bubble-bloom"
  | "frostfall"
  | "golden-dust";

type ParticleKind =
  | "mote"
  | "star"
  | "shooting"
  | "ember"
  | "bubble"
  | "snowflake"
  | "diamond"
  | "bokeh"
  | "speck";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
  colorIndex: number;
  alpha: number;
  rotation: number;
  rotationSpeed: number;
  kind: ParticleKind;
  trail: { x: number; y: number }[];
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  glyph: string;
}

const MAX_PARTICLE_COUNT = 70;
const MIN_PARTICLE_COUNT = 28;

function particleCountFor(width: number, height: number): number {
  const area = Math.max(1, width * height);
  return Math.max(
    MIN_PARTICLE_COUNT,
    Math.min(MAX_PARTICLE_COUNT, Math.round(area / 22000))
  );
}

const PRESET_BY_THEME: Record<string, ParticlePreset> = {
  default: "motes",
  "obsidian-gold": "gold-dust",
  "crimson-forge": "embers",
  "violet-arcane": "stardust",
  "oceanic-teal": "bubbles",
  "frost-monochrome": "frost",
  "ember-rose": "motes",
  "lime-circuit": "motes",
  "arcane-amethyst": "stardust",
  "crimson-ronin": "embers",
  "solaris-ember": "gold-dust",
  "sakura-dusk": "motes",
  "astral-void": "stardust",
  "neon-abyss": "stardust",
  "emerald-ruins": "fireflies",
  "spectral-ice": "frost",
  "blood-moon": "embers",
  "celestial-halo": "gold-dust",
  "sunken-relic": "bubbles",
  "imperial-jade": "fireflies",
  "sovereign-bloodmoon": "embers",
  "gilded-midnight": "gold-dust",
  "celestial-dawn": "stardust",
  "phantom-prism": "frost",
};

function toPatternEffect(patternId: string): PatternEffect | null {
  if (
    patternId === "starfall" ||
    patternId === "ember-storm" ||
    patternId === "bubble-bloom" ||
    patternId === "frostfall" ||
    patternId === "golden-dust"
  ) {
    return patternId;
  }
  return null;
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const red = parseInt(clean.slice(0, 2), 16);
  const green = parseInt(clean.slice(2, 4), 16);
  const blue = parseInt(clean.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function createParticles(
  width: number,
  height: number,
  effect: PatternEffect | null,
  preset: ParticlePreset
): Particle[] {
  return Array.from({ length: particleCountFor(width, height) }, () => {
    const base: Particle = {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.12,
      vy: (Math.random() - 0.5) * 0.08,
      size: 1.5 + Math.random() * 2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.3 + Math.random() * 0.8,
      colorIndex: Math.random() > 0.5 ? 1 : 0,
      alpha: 0.45 + Math.random() * 0.45,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.02,
      kind: "mote",
      trail: [],
      orbitRadius: 0,
      orbitAngle: 0,
      orbitSpeed: 0,
      glyph: "",
    };

    if (effect === "starfall") {
      const shooting = Math.random() < 0.3;
      if (shooting) {
        return {
          ...base,
          kind: "shooting",
          x: -20 + Math.random() * width * 0.7,
          y: -20 + Math.random() * height * 0.45,
          vx: 1.2 + Math.random() * 1.8,
          vy: 0.8 + Math.random() * 1.4,
          size: 1.1 + Math.random() * 1.2,
          alpha: 0.55 + Math.random() * 0.35,
        };
      }
      return {
        ...base,
        kind: "star",
        vx: (Math.random() - 0.5) * 0.06,
        vy: (Math.random() - 0.5) * 0.06,
        size: 1 + Math.random() * 1.8,
        alpha: 0.5 + Math.random() * 0.4,
        rotationSpeed: (Math.random() - 0.5) * 0.025,
      };
    }

    if (effect === "ember-storm") {
      return {
        ...base,
        kind: "ember",
        x: Math.random() * width,
        y: height + Math.random() * height * 0.6,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -(0.8 + Math.random() * 1.6),
        size: 1 + Math.random() * 2.2,
        alpha: 0.5 + Math.random() * 0.4,
      };
    }

    if (effect === "bubble-bloom") {
      return {
        ...base,
        kind: "bubble",
        x: Math.random() * width,
        y: height + Math.random() * height,
        vx: 0,
        vy: -(0.12 + Math.random() * 0.28),
        size: 4 + Math.random() * 10,
        alpha: 0.25 + Math.random() * 0.35,
      };
    }

    if (effect === "frostfall") {
      return {
        ...base,
        kind: Math.random() > 0.35 ? "snowflake" : "diamond",
        vx: (Math.random() - 0.5) * 0.15,
        vy: 0.1 + Math.random() * 0.25,
        size: 2 + Math.random() * 3.5,
        alpha: 0.4 + Math.random() * 0.4,
        rotationSpeed: (Math.random() - 0.5) * 0.018,
      };
    }

    if (effect === "golden-dust") {
      const bokeh = Math.random() < 0.45;
      return {
        ...base,
        kind: bokeh ? "bokeh" : "speck",
        x: width / 2,
        y: height / 2,
        vx: 0,
        vy: 0,
        size: bokeh ? 6 + Math.random() * 14 : 1 + Math.random() * 1.6,
        alpha: bokeh
          ? 0.18 + Math.random() * 0.25
          : 0.5 + Math.random() * 0.4,
        orbitRadius:
          40 + Math.random() * Math.min(width, height) * 0.35,
        orbitAngle: Math.random() * Math.PI * 2,
        orbitSpeed:
          (0.001 + Math.random() * 0.003) * (bokeh ? 0.6 : 1.2),
      };
    }

    if (preset === "fireflies") {
      return {
        ...base,
        vy: (Math.random() - 0.5) * 0.05,
        vx: (Math.random() - 0.5) * 0.07,
        size: 1.5 + Math.random() * 1.5,
        alpha: 0.5 + Math.random() * 0.4,
      };
    }

    if (preset === "aurora") {
      return {
        ...base,
        vy: (Math.random() - 0.5) * 0.02,
        vx: 0.04 + Math.random() * 0.12,
        size: 8 + Math.random() * 14,
        alpha: 0.07 + Math.random() * 0.1,
      };
    }

    if (preset === "constellation") {
      return {
        ...base,
        vy: (Math.random() - 0.5) * 0.04,
        vx: (Math.random() - 0.5) * 0.05,
        size: 1 + Math.random() * 1.5,
        alpha: 0.4 + Math.random() * 0.4,
      };
    }

    if (preset === "runes") {
      const glyphs = ["ᚠ", "ᚢ", "ᚦ", "ᚨ", "ᚱ", "ᚲ", "ᛉ", "ᛟ", "∴", "◇"];
      return {
        ...base,
        vy: 0.2 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.04,
        size: 8 + Math.random() * 7,
        alpha: 0.16 + Math.random() * 0.28,
        glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
      };
    }

    if (preset === "embers") {
      return {
        ...base,
        vy: -(0.16 + Math.random() * 0.35),
        vx: (Math.random() - 0.5) * 0.1,
        size: 1.5 + Math.random() * 1.8,
      };
    }

    if (preset === "bubbles") {
      return {
        ...base,
        vy: -(0.07 + Math.random() * 0.18),
        vx: (Math.random() - 0.5) * 0.06,
        size: 1.8 + Math.random() * 1.6,
        alpha: 0.45 + Math.random() * 0.35,
      };
    }

    if (preset === "frost") {
      return {
        ...base,
        vy: 0.04 + Math.random() * 0.14,
        vx: (Math.random() - 0.5) * 0.22,
        size: 1.5 + Math.random() * 1.5,
      };
    }

    if (preset === "gold-dust") {
      return {
        ...base,
        vy: (Math.random() - 0.5) * 0.06,
        vx: (Math.random() - 0.5) * 0.08,
        size: 1.5 + Math.random() * 1.8,
      };
    }

    return base;
  });
}

function CanvasAtmosphere({
  themeId,
  patternId,
  fxEnabled,
  paused = false,
  viewportMovingRef,
}: CanvasAtmosphereProps) {
  const activeTheme = themeId;
  const activePattern = patternId;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const theme = getTheme(activeTheme);
  const [primary, secondary] = theme.swatches;
  const pattern = getPattern(activePattern);
  const preset =
    pattern.preset === "signature"
      ? (PRESET_BY_THEME[activeTheme] ?? "motes")
      : pattern.preset;
  const effect = toPatternEffect(pattern.id);
  const themeBackground =
    theme.variables["--color-rpg-bg"] ?? "#0b0f19";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];

    const container = containerRef.current;

    const applyResize = () => {
      const rect = container?.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, rect?.width || canvas.clientWidth || 1);
      height = Math.max(1, rect?.height || canvas.clientHeight || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(width, height, effect, preset);
    };

    applyResize();

    let resizeFrame = 0;
    const scheduleResize = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(applyResize);
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && container) {
      observer = new ResizeObserver(scheduleResize);
      observer.observe(container);
    } else {
      window.addEventListener("resize", scheduleResize);
    }

    const cleanupResize = () => {
      cancelAnimationFrame(resizeFrame);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleResize);
    };

    if (!fxEnabled || paused) {
      context.clearRect(0, 0, width, height);
      return cleanupResize;
    }

    const palette = [primary, secondary];

    const resetParticle = (particle: Particle) => {
      if (effect === "starfall" && particle.kind === "shooting") {
        particle.x = -20 + Math.random() * width * 0.3;
        particle.y = -20 + Math.random() * height * 0.25;
      } else if (effect === "bubble-bloom") {
        particle.y = height + 20;
        particle.x = Math.random() * width;
      } else if (effect === "ember-storm") {
        particle.y = height + 20;
        particle.x = Math.random() * width;
      } else if (effect === "frostfall") {
        particle.y = -20;
        particle.x = Math.random() * width;
      } else {
        particle.y = Math.random() * height;
        particle.x = Math.random() * width;
      }
    };

    let lastPaintTimestamp = 0;

    const draw = (timestamp: number) => {
      if (viewportMovingRef?.current) {
        frame = requestAnimationFrame(draw);
        return;
      }
      if (lastPaintTimestamp !== 0 && timestamp - lastPaintTimestamp < 33) {
        frame = requestAnimationFrame(draw);
        return;
      }
      lastPaintTimestamp = timestamp;
      const time = timestamp / 1000;
      context.clearRect(0, 0, width, height);

      for (const particle of particles) {
        if (effect === "starfall") {
          if (particle.kind === "shooting") {
            particle.trail.push({ x: particle.x, y: particle.y });
            if (particle.trail.length > 12) particle.trail.shift();
            particle.x += particle.vx;
            particle.y += particle.vy;
            if (particle.y > height + 30 || particle.x > width + 30) {
              resetParticle(particle);
              particle.trail = [];
            }
          } else {
            particle.x +=
              Math.sin(time * particle.speed + particle.phase) * 0.08 +
              particle.vx;
            particle.y +=
              Math.cos(time * particle.speed * 0.7 + particle.phase) * 0.06 +
              particle.vy;
            particle.rotation += particle.rotationSpeed;
            if (particle.x < -20) particle.x = width + 20;
            if (particle.x > width + 20) particle.x = -20;
            if (particle.y < -20) particle.y = height + 20;
            if (particle.y > height + 20) particle.y = -20;
          }
        } else if (effect === "ember-storm") {
          particle.x +=
            Math.sin(time * particle.speed * 2 + particle.phase) * 0.7 +
            particle.vx;
          particle.y += particle.vy;
          if (particle.y < -20) resetParticle(particle);
        } else if (effect === "bubble-bloom") {
          particle.x +=
            Math.sin(time * particle.speed + particle.phase) * 0.25;
          particle.y += particle.vy;
          if (particle.y < -30) resetParticle(particle);
        } else if (effect === "frostfall") {
          particle.x +=
            Math.sin(time * particle.speed + particle.phase) * 0.25 +
            particle.vx;
          particle.y += particle.vy;
          particle.rotation += particle.rotationSpeed;
          if (particle.y > height + 20) resetParticle(particle);
        } else if (effect === "golden-dust") {
          particle.orbitAngle += particle.orbitSpeed;
          const pulse = Math.sin(time * 0.5 + particle.phase) * 8;
          particle.x =
            width / 2 +
            Math.cos(particle.orbitAngle) *
              (particle.orbitRadius + pulse);
          particle.y =
            height / 2 +
            Math.sin(particle.orbitAngle) *
              (particle.orbitRadius + pulse) *
              0.55;
        } else {
          particle.x +=
            particle.vx +
            Math.sin(time * particle.speed + particle.phase) * 0.08;
          particle.y += particle.vy;

          if (particle.y < -12) {
            particle.y = height + 12;
            particle.x = Math.random() * width;
          } else if (particle.y > height + 12) {
            particle.y = -12;
            particle.x = Math.random() * width;
          }
          if (particle.x < -12) particle.x = width + 12;
          if (particle.x > width + 12) particle.x = -12;
        }

        const color = palette[particle.colorIndex % palette.length];
        const twinkle =
          0.7 + 0.3 * Math.sin(time * 1.6 + particle.phase);
        const flicker =
          0.5 +
          0.5 * Math.sin(time * 12 + particle.phase * 3);

        context.save();
        context.strokeStyle = color;
        context.fillStyle = color;

        if (effect === "starfall" && particle.kind === "star") {
          context.translate(particle.x, particle.y);
          context.rotate(particle.rotation);
          context.globalAlpha = particle.alpha * twinkle;
          context.lineWidth = 1;
          context.shadowBlur = 10;
          context.shadowColor = color;

          const arm = particle.size * 3;
          context.beginPath();
          context.moveTo(-arm, 0);
          context.lineTo(arm, 0);
          context.moveTo(0, -arm);
          context.lineTo(0, arm);
          context.stroke();

          context.globalAlpha = particle.alpha * 0.55;
          context.beginPath();
          context.arc(0, 0, particle.size * 0.9, 0, Math.PI * 2);
          context.fill();
        } else if (effect === "starfall") {
          context.globalAlpha = particle.alpha;
          context.lineCap = "round";
          context.shadowBlur = 10;
          context.shadowColor = color;

          for (let i = 1; i < particle.trail.length; i += 1) {
            const ratio = i / particle.trail.length;
            context.globalAlpha = particle.alpha * ratio * 0.8;
            context.lineWidth = Math.max(0.5, particle.size * ratio);
            context.beginPath();
            context.moveTo(
              particle.trail[i - 1].x,
              particle.trail[i - 1].y
            );
            context.lineTo(particle.trail[i].x, particle.trail[i].y);
            context.stroke();
          }

          context.globalAlpha = particle.alpha;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.fill();
        } else if (effect === "ember-storm") {
          context.globalAlpha = particle.alpha * flicker;
          context.lineWidth = particle.size * 0.8;
          context.lineCap = "round";
          context.shadowBlur = 10;
          context.shadowColor = color;
          context.beginPath();
          context.moveTo(
            particle.x - particle.vx * 5,
            particle.y - particle.vy * 5
          );
          context.lineTo(particle.x, particle.y);
          context.stroke();
        } else if (effect === "bubble-bloom") {
          const radius = particle.size / 2;
          context.globalAlpha = particle.alpha * twinkle;
          context.lineWidth = 1;
          context.shadowBlur = 6;
          context.shadowColor = color;
          context.beginPath();
          context.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
          context.stroke();

          context.shadowBlur = 0;
          context.globalAlpha = Math.min(1, particle.alpha * 1.8);
          context.fillStyle = "#e2e8f0";
          context.beginPath();
          context.arc(
            particle.x - radius * 0.35,
            particle.y - radius * 0.35,
            Math.max(1, radius * 0.16),
            0,
            Math.PI * 2
          );
          context.fill();
        } else if (effect === "frostfall") {
          context.translate(particle.x, particle.y);
          context.rotate(particle.rotation);
          context.globalAlpha = particle.alpha * twinkle;
          context.lineWidth = 1;
          context.shadowBlur = 6;
          context.shadowColor = color;

          if (particle.kind === "snowflake") {
            for (let armIndex = 0; armIndex < 6; armIndex += 1) {
              const angle = (Math.PI / 3) * armIndex;
              const dx = Math.cos(angle) * particle.size;
              const dy = Math.sin(angle) * particle.size;
              context.beginPath();
              context.moveTo(0, 0);
              context.lineTo(dx, dy);
              context.stroke();

              if (particle.size > 3) {
                const branchLength = particle.size * 0.35;
                const bx = dx * 0.62;
                const by = dy * 0.62;
                context.beginPath();
                context.moveTo(bx, by);
                context.lineTo(
                  bx + Math.cos(angle + 0.6) * branchLength,
                  by + Math.sin(angle + 0.6) * branchLength
                );
                context.stroke();
                context.beginPath();
                context.moveTo(bx, by);
                context.lineTo(
                  bx + Math.cos(angle - 0.6) * branchLength,
                  by + Math.sin(angle - 0.6) * branchLength
                );
                context.stroke();
              }
            }
          } else {
            context.beginPath();
            context.moveTo(0, -particle.size);
            context.lineTo(particle.size * 0.7, 0);
            context.lineTo(0, particle.size);
            context.lineTo(-particle.size * 0.7, 0);
            context.closePath();
            context.stroke();
          }
        } else if (effect === "golden-dust") {
          if (particle.kind === "bokeh") {
            const gradient = context.createRadialGradient(
              particle.x,
              particle.y,
              0,
              particle.x,
              particle.y,
              particle.size
            );
            gradient.addColorStop(0, withAlpha(color, 0.55));
            gradient.addColorStop(0.4, withAlpha(color, 0.22));
            gradient.addColorStop(1, withAlpha(color, 0));
            context.globalAlpha = particle.alpha * twinkle;
            context.fillStyle = gradient;
            context.beginPath();
            context.arc(
              particle.x,
              particle.y,
              particle.size,
              0,
              Math.PI * 2
            );
            context.fill();
          } else {
            context.globalAlpha = particle.alpha * twinkle;
            context.shadowBlur = 10;
            context.shadowColor = color;
            context.beginPath();
            context.arc(
              particle.x,
              particle.y,
              particle.size,
              0,
              Math.PI * 2
            );
            context.fill();
          }
        } else if (preset === "fireflies") {
          const blink =
            0.35 + 0.65 * Math.abs(Math.sin(time * 2.4 + particle.phase));
          context.globalAlpha = particle.alpha * blink;
          context.shadowBlur = 12;
          context.shadowColor = color;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.fill();
        } else if (preset === "aurora") {
          context.globalAlpha = particle.alpha * twinkle;
          context.shadowBlur = 20;
          context.shadowColor = color;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.fill();
        } else if (preset === "runes") {
          context.globalAlpha = particle.alpha;
          context.font = `${particle.size}px ui-monospace, monospace`;
          context.textAlign = "center";
          context.shadowBlur = 8;
          context.shadowColor = color;
          context.fillText(particle.glyph, particle.x, particle.y);
        } else if (preset === "constellation") {
          context.globalAlpha = particle.alpha * twinkle;
          context.shadowBlur = 8;
          context.shadowColor = color;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.fill();
        } else if (preset === "bubbles") {
          context.globalAlpha = particle.alpha * twinkle;
          context.lineWidth = 1;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.stroke();
        } else if (preset === "frost") {
          context.globalAlpha = particle.alpha * twinkle;
          context.lineWidth = 1;
          context.beginPath();
          context.moveTo(particle.x, particle.y - particle.size);
          context.lineTo(
            particle.x + particle.size,
            particle.y + particle.size
          );
          context.lineTo(
            particle.x - particle.size,
            particle.y + particle.size
          );
          context.closePath();
          context.fill();
        } else {
          context.globalAlpha = particle.alpha * twinkle;
          context.shadowBlur = 10;
          context.shadowColor = primary;
          context.beginPath();
          context.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
          );
          context.fill();
        }

        context.restore();
      }

      if (preset === "constellation") {
        context.globalAlpha = 0.16;
        context.strokeStyle = primary;
        context.lineWidth = 0.6;
        context.shadowBlur = 0;
        const maxDistanceSq = 95 * 95;
        context.beginPath();
        for (let first = 0; first < particles.length; first += 1) {
          for (let second = first + 1; second < particles.length; second += 1) {
            const a = particles[first];
            const b = particles[second];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            if (dx * dx + dy * dy > maxDistanceSq) continue;
            context.moveTo(a.x, a.y);
            context.lineTo(b.x, b.y);
          }
        }
        // One stroke for every segment is much cheaper than one per pair.
        context.stroke();
      }

      frame = requestAnimationFrame(draw);
    };

    let running = true;
    const start = () => {
      if (running) return;
      running = true;
      frame = requestAnimationFrame(draw);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };
    const handleVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    frame = requestAnimationFrame(draw);

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", handleVisibility);
      context.clearRect(0, 0, width, height);
      cleanupResize();
    };
  }, [fxEnabled, paused, preset, primary, secondary, effect, viewportMovingRef]);

  useEffect(() => {
    const spotlight = spotlightRef.current;
    if (!spotlight) return;

    if (!fxEnabled || paused) {
      spotlight.style.opacity = "0";
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (viewportMovingRef?.current) return;
      const layer = spotlight.parentElement;
      if (!layer) return;

      const rect = layer.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const isInside =
        x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;

      if (!isInside) {
        spotlight.style.opacity = "0";
        return;
      }

      spotlight.style.setProperty("--spot-x", `${x}px`);
      spotlight.style.setProperty("--spot-y", `${y}px`);
      spotlight.style.opacity = "0.16";
    };

    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [fxEnabled, paused, viewportMovingRef]);

  const glowClass = fxEnabled ? "atmosphere-glow" : "";
  const pausedClass = paused ? "atmosphere-paused" : "";

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      <div
        className={`absolute -left-[18%] -top-[22%] h-[85%] w-[85%] rounded-full ${glowClass} ${pausedClass}`}
        style={{
          background: `radial-gradient(circle, ${primary}3d 0%, ${primary}24 34%, ${primary}0d 56%, transparent 74%)`,
        }}
      />
      <div
        className={`absolute -right-[16%] -bottom-[24%] h-[80%] w-[80%] rounded-full ${
          fxEnabled ? "atmosphere-glow-b" : ""
        } ${pausedClass}`}
        style={{
          background: `radial-gradient(circle, ${secondary}38 0%, ${secondary}1f 36%, ${secondary}0a 58%, transparent 76%)`,
        }}
      />

      <div className="absolute inset-0 flex items-center justify-center">
        <svg
          viewBox="0 0 600 600"
          className={`h-[70vmin] w-[70vmin] max-h-[760px] max-w-[760px] ${
            fxEnabled ? "atmosphere-compass" : ""
          } ${pausedClass}`}
          style={{ color: primary, opacity: 0.08 }}
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
        >
          <circle cx="300" cy="300" r="280" strokeOpacity="0.8" />
          <circle
            cx="300"
            cy="300"
            r="220"
            strokeOpacity="0.55"
            strokeDasharray="3 9"
          />
          <circle cx="300" cy="300" r="150" strokeOpacity="0.4" />
          <circle cx="300" cy="300" r="70" strokeOpacity="0.35" />
          <path d="M300 20 L300 580 M20 300 L580 300" strokeOpacity="0.3" />
          <path
            d="M102 102 L498 498 M498 102 L102 498"
            strokeOpacity="0.2"
          />
          <polygon points="300,150 430,375 170,375" strokeOpacity="0.45" />
          <polygon points="300,450 170,225 430,225" strokeOpacity="0.3" />
          <circle cx="300" cy="20" r="2.5" fill="currentColor" stroke="none" />
          <circle cx="300" cy="580" r="2.5" fill="currentColor" stroke="none" />
          <circle cx="20" cy="300" r="2.5" fill="currentColor" stroke="none" />
          <circle cx="580" cy="300" r="2.5" fill="currentColor" stroke="none" />
          <circle cx="102" cy="102" r="2" fill="currentColor" stroke="none" />
          <circle cx="498" cy="102" r="2" fill="currentColor" stroke="none" />
          <circle cx="102" cy="498" r="2" fill="currentColor" stroke="none" />
          <circle cx="498" cy="498" r="2" fill="currentColor" stroke="none" />
        </svg>
      </div>

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 42%, ${themeBackground} 100%)`,
        }}
      />

      <div
        ref={spotlightRef}
        className="absolute inset-0 opacity-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(450px circle at var(--spot-x, 50%) var(--spot-y, 50%), ${primary}, transparent 70%)`,
        }}
      />
    </div>
  );
}

export default memo(CanvasAtmosphere);
