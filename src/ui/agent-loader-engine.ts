export type AgentLoaderState = 'thinking' | 'working' | 'waiting' | 'done' | 'error';

export type ActiveLoaderState = 'thinking' | 'working' | 'waiting';

export interface RippleStateConfig {
  /** Wave count `n` in `r = 22 + a sin(nθ)` */
  waves: number;
  /** Wave amplitude `a` in logical 64-unit square */
  amplitude: number;
  /** Head speed in logical 64-unit square units per second */
  speed: number;
  /** Whole-curve spin in radians per second */
  spin: number;
  /** Trail length as a share of the closed curve */
  trail: number;
  /** Guide tone multiplier */
  guide: number;
}

/**
 * Locked owner-tuned Ripple curve loader tokens.
 */
export const AGENT_LOADER_TOKENS = {
  family: 'ripple' as const,
  baseRadius: 22,
  resampleCount: 240,
  guideWidth: 2.8,
  guideTone: 0.16,
  headWidth: 5.2,
  fadeCurve: 1.6,
  widthCurve: 1.1,
  morphMs: 520,
  fadeOutMs: 240,
  writeDelayMs: 140,
  writeMs: 420,
  leaveFadeMs: 160,
  returnFadeMs: 240,
  markWidth: 4.8,
  shakeUnits: 1.6,
  states: {
    thinking: { waves: 6, amplitude: 4, speed: 60, spin: 0.15, trail: 0.28, guide: 1 },
    working: { waves: 9, amplitude: 4.5, speed: 96, spin: 0.9, trail: 0.22, guide: 1 },
    waiting: { waves: 3, amplitude: 3, speed: 26, spin: 0, trail: 0.42, guide: 0.6 },
  } satisfies Record<ActiveLoaderState, RippleStateConfig>,
} as const;

export const RESAMPLE_COUNT = AGENT_LOADER_TOKENS.resampleCount;
const CENTER = 32;
const TAU = Math.PI * 2;

export interface Point2D {
  x: number;
  y: number;
}

export interface ResampledCurve {
  points: Point2D[];
  perimeter: number;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Computes an opaque RGB string mixing `bgRgb` and `inkRgb` by `tone` in `[0, 1]`.
 * Prevents overlapping round line caps from darkening into alpha beads.
 */
export function mixOpaqueRgb(
  bgRgb: [number, number, number],
  inkRgb: [number, number, number],
  tone: number,
): string {
  const t = Math.max(0, Math.min(1, tone));
  const r = Math.round(bgRgb[0] + (inkRgb[0] - bgRgb[0]) * t);
  const g = Math.round(bgRgb[1] + (inkRgb[1] - bgRgb[1]) * t);
  const b = Math.round(bgRgb[2] + (inkRgb[2] - bgRgb[2]) * t);
  return `rgb(${r},${g},${b})`;
}

/**
 * Resamples a closed 2D polyline to `count` evenly spaced points by arc length.
 */
export function resampleClosedCurve(raw: Point2D[], count = RESAMPLE_COUNT): ResampledCurve {
  const n = raw.length;
  if (n < 2) {
    return {
      points: Array.from({ length: count }, () => ({ x: CENTER, y: CENTER })),
      perimeter: 1,
    };
  }

  const cumLen = new Float64Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const a = raw[i]!;
    const b = raw[(i + 1) % n]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cumLen[i + 1] = total;
  }

  if (total < 1e-6) {
    return {
      points: Array.from({ length: count }, () => ({ ...raw[0]! })),
      perimeter: 1,
    };
  }

  const points: Point2D[] = new Array(count);
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (i / count) * total;
    while (seg < n - 1 && cumLen[seg + 1]! < target) {
      seg += 1;
    }
    const segStart = cumLen[seg]!;
    const segEnd = cumLen[seg + 1]!;
    const span = segEnd - segStart;
    const u = span > 1e-9 ? (target - segStart) / span : 0;
    const p0 = raw[seg]!;
    const p1 = raw[(seg + 1) % n]!;
    points[i] = {
      x: p0.x + (p1.x - p0.x) * u,
      y: p0.y + (p1.y - p0.y) * u,
    };
  }
  return { points, perimeter: total };
}

/**
 * Generates the arc-length resampled Ripple curve (`r = 22 + a sin(nθ)`) for an active state.
 * All points stay within radius 26.5 of centre (32, 32) so nothing clips in the 64-unit square.
 */
export function buildRippleCurve(state: ActiveLoaderState): ResampledCurve {
  const { waves, amplitude } = AGENT_LOADER_TOKENS.states[state];
  const samples = 360;
  const raw: Point2D[] = Array.from({ length: samples }, (_, i) => {
    const theta = (i / samples) * TAU;
    const r = AGENT_LOADER_TOKENS.baseRadius + amplitude * Math.sin(waves * theta);
    return { x: CENTER + r * Math.cos(theta), y: CENTER + r * Math.sin(theta) };
  });
  return resampleClosedCurve(raw, RESAMPLE_COUNT);
}

const precomputedCurveCache: Partial<Record<ActiveLoaderState, ResampledCurve>> = {};

function getPrecomputedCurve(state: ActiveLoaderState): ResampledCurve {
  let curve = precomputedCurveCache[state];
  if (!curve) {
    curve = buildRippleCurve(state);
    precomputedCurveCache[state] = curve;
  }
  return curve;
}

function easeOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

function samplePointXY(pts: Point2D[], frac: number, out: [number, number]): void {
  const n = pts.length;
  const wrapped = ((frac % 1) + 1) % 1;
  const pos = wrapped * n;
  const idx = Math.floor(pos) % n;
  const next = (idx + 1) % n;
  const u = pos - Math.floor(pos);
  const a = pts[idx]!;
  const b = pts[next]!;
  out[0] = a.x + (b.x - a.x) * u;
  out[1] = a.y + (b.y - a.y) * u;
}

function drawStrokeSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0) return;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p);
  ctx.stroke();
}

function drawCompletionMark(
  ctx: CanvasRenderingContext2D,
  kind: 'done' | 'error',
  writeProgress: number,
  fadeOpacity: number,
  shakeElapsedSec: number,
  bgRgb: [number, number, number],
  inkRgb: [number, number, number],
): void {
  if (fadeOpacity <= 0.005 || writeProgress <= 0) return;
  const shakeX =
    kind === 'error' && shakeElapsedSec > 0
      ? AGENT_LOADER_TOKENS.shakeUnits *
        Math.sin(TAU * 7 * shakeElapsedSec) *
        Math.exp(-7 * shakeElapsedSec)
      : 0;

  ctx.save();
  ctx.translate(shakeX, 0);
  ctx.strokeStyle = mixOpaqueRgb(bgRgb, inkRgb, fadeOpacity);
  ctx.lineWidth = AGENT_LOADER_TOKENS.markWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'done') {
    const l1 = Math.hypot(27 - 17, 43 - 33);
    const l2 = Math.hypot(47 - 27, 22 - 43);
    const split = l1 / (l1 + l2);
    if (writeProgress <= split) {
      drawStrokeSegment(ctx, 17, 33, 27, 43, writeProgress / split);
    } else {
      const p2 = (writeProgress - split) / (1 - split);
      ctx.beginPath();
      ctx.moveTo(17, 33);
      ctx.lineTo(27, 43);
      ctx.lineTo(27 + (47 - 27) * p2, 43 + (22 - 43) * p2);
      ctx.stroke();
    }
  } else {
    const p1 = Math.min(1, writeProgress * 2);
    const p2 = Math.max(0, Math.min(1, (writeProgress - 0.5) * 2));
    drawStrokeSegment(ctx, 21, 21, 43, 43, p1);
    if (p2 > 0) {
      drawStrokeSegment(ctx, 43, 21, 21, 43, p2);
    }
  }

  ctx.restore();
}

/**
 * Stateful canvas renderer for one `<AgentLoader />` instance.
 * Driven by one shared `requestAnimationFrame` loop so multiple loaders stay at locked 60fps.
 */
export class AgentLoaderController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private state: AgentLoaderState;
  private lastActiveState: ActiveLoaderState;
  private bgRgb: [number, number, number];
  private inkRgb: [number, number, number];
  private errorInkRgb: [number, number, number];
  private reducedMotion = false;
  private visible = true;

  private fromCurve: ResampledCurve;
  private toCurve: ResampledCurve;
  private currentPoints: Point2D[];
  private currentPerimeter: number;
  private morphElapsed: number;
  private headDist = 0;
  private angle = 0;

  private speed: number;
  private spin: number;
  private trail: number;
  private guideStrength: number;

  private loaderOpacity = 1;
  private markKind: 'done' | 'error' | null = null;
  private markTimer = 0;
  private leavingMarkKind: 'done' | 'error' | null = null;
  private leavingMarkFade = 0;
  private cachedCssSize: number;
  private readonly p0Buf: [number, number] = [0, 0];
  private readonly p1Buf: [number, number] = [0, 0];

  constructor(
    canvas: HTMLCanvasElement,
    initialState: AgentLoaderState,
    bgHex: string,
    inkHex: string,
    errorInkHex: string,
    reducedMotion: boolean,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cachedCssSize = Number(canvas.dataset.size) || canvas.clientWidth || 24;
    this.bgRgb = parseHexRgb(bgHex);
    this.inkRgb = parseHexRgb(inkHex);
    this.errorInkRgb = parseHexRgb(errorInkHex);
    this.reducedMotion = reducedMotion;

    const initialActive: ActiveLoaderState =
      initialState === 'done' || initialState === 'error' ? 'thinking' : initialState;
    this.state = initialState;
    this.lastActiveState = initialActive;

    const initCurve = getPrecomputedCurve(initialActive);
    this.fromCurve = initCurve;
    this.toCurve = initCurve;
    this.currentPoints = initCurve.points.map((p) => ({ x: p.x, y: p.y }));
    this.currentPerimeter = initCurve.perimeter;
    this.morphElapsed = AGENT_LOADER_TOKENS.morphMs / 1000;

    const cfg = AGENT_LOADER_TOKENS.states[initialActive];
    this.speed = cfg.speed;
    this.spin = cfg.spin;
    this.trail = cfg.trail;
    this.guideStrength = cfg.guide;

    if (initialState === 'done' || initialState === 'error') {
      this.loaderOpacity = 0;
      this.markKind = initialState;
      this.markTimer =
        (AGENT_LOADER_TOKENS.writeDelayMs + AGENT_LOADER_TOKENS.writeMs) / 1000 +
        (reducedMotion ? 1 : 0);
    }

    this.draw();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.draw();
  }

  setColors(bgHex: string, inkHex: string, errorInkHex: string): void {
    this.bgRgb = parseHexRgb(bgHex);
    this.inkRgb = parseHexRgb(inkHex);
    this.errorInkRgb = parseHexRgb(errorInkHex);
    this.draw();
  }

  setState(next: AgentLoaderState): void {
    if (next === this.state) return;
    const prev = this.state;
    this.state = next;

    if (next === 'done' || next === 'error') {
      this.markKind = next;
      this.markTimer = this.reducedMotion ? 10 : 0;
      if (this.reducedMotion) this.loaderOpacity = 0;
      this.leavingMarkKind = null;
      this.leavingMarkFade = 0;
      this.draw();
      return;
    }

    if (prev === 'done' || prev === 'error') {
      this.leavingMarkKind = prev;
      this.leavingMarkFade = this.reducedMotion ? 0 : AGENT_LOADER_TOKENS.leaveFadeMs / 1000;
      this.markKind = null;
      this.markTimer = 0;
      if (this.reducedMotion) this.loaderOpacity = 1;
    }

    this.lastActiveState = next;
    const target = getPrecomputedCurve(next);
    if (this.reducedMotion) {
      this.fromCurve = target;
      this.toCurve = target;
      this.currentPoints = target.points.map((p) => ({ x: p.x, y: p.y }));
      this.currentPerimeter = target.perimeter;
      this.morphElapsed = AGENT_LOADER_TOKENS.morphMs / 1000;
    } else {
      this.fromCurve = {
        points: this.currentPoints.map((p) => ({ x: p.x, y: p.y })),
        perimeter: this.currentPerimeter,
      };
      this.toCurve = target;
      this.morphElapsed = 0;
    }
    this.draw();
  }

  isActiveForScheduler(): boolean {
    if (!this.visible || this.reducedMotion) return false;
    if (this.state === 'done' || this.state === 'error') {
      const doneAt =
        (AGENT_LOADER_TOKENS.writeDelayMs + AGENT_LOADER_TOKENS.writeMs) / 1000 +
        (this.state === 'error' ? 1.1 : 0.1);
      return this.markTimer < doneAt || this.loaderOpacity > 0.005;
    }
    return true;
  }

  step(dtRaw: number): void {
    if (!this.visible || this.reducedMotion) return;
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));

    const followRate = this.state === 'error' ? 16 : this.state === 'done' ? 4 : 7;
    const alpha = Math.min(1, dt * followRate);
    const isTerminal = this.state === 'done' || this.state === 'error';
    const targetCfg = AGENT_LOADER_TOKENS.states[this.lastActiveState];

    this.speed += ((isTerminal ? 0 : targetCfg.speed) - this.speed) * alpha;
    this.spin += ((isTerminal ? 0 : targetCfg.spin) - this.spin) * alpha;
    this.trail += (targetCfg.trail - this.trail) * alpha;
    this.guideStrength += (targetCfg.guide - this.guideStrength) * alpha;

    if (isTerminal) {
      const fadeSec = AGENT_LOADER_TOKENS.fadeOutMs / 1000;
      this.loaderOpacity = Math.max(0, this.loaderOpacity - dt / fadeSec);
      this.markTimer += dt;
    } else {
      if (this.leavingMarkFade > 0) {
        this.leavingMarkFade = Math.max(0, this.leavingMarkFade - dt);
        if (this.leavingMarkFade === 0) this.leavingMarkKind = null;
      }
      if (this.loaderOpacity < 1) {
        this.loaderOpacity = Math.min(
          1,
          this.loaderOpacity + dt / (AGENT_LOADER_TOKENS.returnFadeMs / 1000),
        );
      }
    }

    const morphSec = AGENT_LOADER_TOKENS.morphMs / 1000;
    if (this.morphElapsed < morphSec) {
      this.morphElapsed = Math.min(morphSec, this.morphElapsed + dt);
      const u = easeOutCubic(this.morphElapsed / morphSec);
      const fromPts = this.fromCurve.points;
      const toPts = this.toCurve.points;
      const curPts = this.currentPoints;
      for (let i = 0; i < RESAMPLE_COUNT; i += 1) {
        const a = fromPts[i]!;
        const b = toPts[i]!;
        const dst = curPts[i]!;
        dst.x = a.x + (b.x - a.x) * u;
        dst.y = a.y + (b.y - a.y) * u;
      }
      this.currentPerimeter =
        this.fromCurve.perimeter + (this.toCurve.perimeter - this.fromCurve.perimeter) * u;
    }

    this.headDist += this.speed * dt;
    this.angle += this.spin * dt;
    this.draw();
  }

  draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const dpr = Math.max(
      2,
      Math.min(3, (typeof window !== 'undefined' ? window.devicePixelRatio : 2) || 2),
    );
    const cssSize = Number(this.canvas.dataset.size) || this.cachedCssSize || 24;
    const pixelSize = Math.max(32, Math.round(cssSize * dpr));
    if (this.canvas.width !== pixelSize || this.canvas.height !== pixelSize) {
      this.canvas.width = pixelSize;
      this.canvas.height = pixelSize;
    }

    ctx.save();
    ctx.setTransform(pixelSize / 64, 0, 0, pixelSize / 64, 0, 0);
    ctx.clearRect(0, 0, 64, 64);

    if (this.loaderOpacity > 0.005) {
      const pts = this.currentPoints;
      const baseTone = AGENT_LOADER_TOKENS.guideTone * this.guideStrength;

      // Rotate via Canvas 2D transform matrix instead of allocating 240 rotated points per frame.
      ctx.save();
      if (Math.abs(this.angle) >= 1e-6) {
        ctx.translate(CENTER, CENTER);
        ctx.rotate(this.angle);
        ctx.translate(-CENTER, -CENTER);
      }

      // Full closed guide
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i += 1) {
        const pt = pts[i]!;
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      ctx.strokeStyle = mixOpaqueRgb(this.bgRgb, this.inkRgb, baseTone * this.loaderOpacity);
      ctx.lineWidth = AGENT_LOADER_TOKENS.guideWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Head & growing opaque trail (zero-allocation scalar sampling; ~28 smooth segments at icon sizes)
      const headFrac = this.reducedMotion ? 0 : this.headDist / Math.max(1, this.currentPerimeter);
      const segments = Math.min(32, Math.max(14, Math.round(96 * this.trail)));
      const p0 = this.p0Buf;
      const p1 = this.p1Buf;
      samplePointXY(pts, headFrac - this.trail, p0);
      for (let i = 0; i < segments; i += 1) {
        const s1 = (i + 1) / segments;
        const sMid = (i + 0.5) / segments;
        samplePointXY(pts, headFrac - this.trail * (1 - s1), p1);
        const tone =
          (baseTone + (1 - baseTone) * Math.pow(sMid, AGENT_LOADER_TOKENS.fadeCurve)) *
          this.loaderOpacity;
        const width =
          AGENT_LOADER_TOKENS.guideWidth +
          (AGENT_LOADER_TOKENS.headWidth - AGENT_LOADER_TOKENS.guideWidth) *
            Math.pow(sMid, AGENT_LOADER_TOKENS.widthCurve);
        ctx.strokeStyle = mixOpaqueRgb(this.bgRgb, this.inkRgb, tone);
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.stroke();
        p0[0] = p1[0];
        p0[1] = p1[1];
      }

      ctx.restore();
    }

    if (this.leavingMarkKind && this.leavingMarkFade > 0) {
      const fade = this.leavingMarkFade / (AGENT_LOADER_TOKENS.leaveFadeMs / 1000);
      const ink = this.leavingMarkKind === 'error' ? this.errorInkRgb : this.inkRgb;
      drawCompletionMark(ctx, this.leavingMarkKind, 1, fade, 0, this.bgRgb, ink);
    }

    if (this.markKind) {
      const delaySec = AGENT_LOADER_TOKENS.writeDelayMs / 1000;
      const writeSec = AGENT_LOADER_TOKENS.writeMs / 1000;
      const writeProgress = this.reducedMotion
        ? 1
        : Math.max(0, Math.min(1, (this.markTimer - delaySec) / writeSec));
      const shakeElapsed = this.reducedMotion
        ? 0
        : Math.max(0, this.markTimer - (delaySec + writeSec));
      const ink = this.markKind === 'error' ? this.errorInkRgb : this.inkRgb;
      drawCompletionMark(ctx, this.markKind, writeProgress, 1, shakeElapsed, this.bgRgb, ink);
    }

    ctx.restore();
  }
}

// Single shared requestAnimationFrame loop across all visible AgentLoader canvases.
const activeControllers = new Set<AgentLoaderController>();
let rafId: number | null = null;
let lastFrameAt = 0;
let visibilityBound = false;

function ensureVisibilityListener(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && activeControllers.size > 0) {
      kickLoaderScheduler();
    }
  });
}

function tickAll(now: number): void {
  rafId = null;
  if (typeof document !== 'undefined' && document.hidden) {
    // Pause rAF loop completely while hidden; visibilitychange will restart it.
    lastFrameAt = 0;
    return;
  }

  const dt = lastFrameAt > 0 ? (now - lastFrameAt) / 1000 : 1 / 60;
  lastFrameAt = now;

  let anyActive = false;
  for (const ctrl of activeControllers) {
    if (ctrl.isActiveForScheduler()) {
      ctrl.step(dt);
      anyActive = true;
    }
  }

  if (anyActive && activeControllers.size > 0) {
    rafId = requestAnimationFrame(tickAll);
  } else {
    lastFrameAt = 0;
  }
}

export function registerLoaderController(ctrl: AgentLoaderController): () => void {
  ensureVisibilityListener();
  activeControllers.add(ctrl);
  kickLoaderScheduler();
  return () => {
    activeControllers.delete(ctrl);
    if (activeControllers.size === 0 && rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
      lastFrameAt = 0;
    }
  };
}

export function kickLoaderScheduler(): void {
  if (rafId !== null || typeof requestAnimationFrame !== 'function') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  for (const ctrl of activeControllers) {
    if (ctrl.isActiveForScheduler()) {
      lastFrameAt = performance.now();
      rafId = requestAnimationFrame(tickAll);
      return;
    }
  }
}
