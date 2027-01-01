import { describe, expect, it } from 'vitest';
import {
  AGENT_LOADER_TOKENS,
  buildRippleCurve,
  mixOpaqueRgb,
  parseHexRgb,
  RESAMPLE_COUNT,
  resampleClosedCurve,
  type ActiveLoaderState,
} from '../src/ui/agent-loader-engine';

describe('agent-loader-engine', () => {
  it('locks the owner-tuned Ripple curve parameters as constants', () => {
    expect(AGENT_LOADER_TOKENS.family).toBe('ripple');
    expect(AGENT_LOADER_TOKENS.states.thinking).toEqual({
      waves: 6,
      amplitude: 4,
      speed: 60,
      spin: 0.15,
      trail: 0.28,
      guide: 1,
    });
    expect(AGENT_LOADER_TOKENS.states.working).toEqual({
      waves: 9,
      amplitude: 4.5,
      speed: 96,
      spin: 0.9,
      trail: 0.22,
      guide: 1,
    });
    expect(AGENT_LOADER_TOKENS.states.waiting).toEqual({
      waves: 3,
      amplitude: 3,
      speed: 26,
      spin: 0,
      trail: 0.42,
      guide: 0.6,
    });
    expect(AGENT_LOADER_TOKENS.morphMs).toBe(520);
    expect(AGENT_LOADER_TOKENS.guideWidth).toBe(2.8);
    expect(AGENT_LOADER_TOKENS.headWidth).toBe(5.2);
  });

  it('resamples closed curves to 240 evenly spaced points by arc length', () => {
    const square = [
      { x: 10, y: 10 },
      { x: 54, y: 10 },
      { x: 54, y: 54 },
      { x: 10, y: 54 },
    ];
    const resampled = resampleClosedCurve(square, RESAMPLE_COUNT);
    expect(resampled.points).toHaveLength(RESAMPLE_COUNT);
    expect(resampled.perimeter).toBeCloseTo(44 * 4, 3);

    const expectedStep = resampled.perimeter / RESAMPLE_COUNT;
    for (let i = 0; i < RESAMPLE_COUNT; i += 1) {
      const a = resampled.points[i]!;
      const b = resampled.points[(i + 1) % RESAMPLE_COUNT]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      expect(dist).toBeLessThanOrEqual(expectedStep + 0.05);
      expect(dist).toBeGreaterThan(expectedStep * 0.65);
    }
  });

  it('keeps all Ripple states strictly within radius 26.6 of centre (32, 32)', () => {
    const states: ActiveLoaderState[] = ['thinking', 'working', 'waiting'];
    for (const state of states) {
      const curve = buildRippleCurve(state);
      expect(curve.points).toHaveLength(RESAMPLE_COUNT);
      expect(curve.perimeter).toBeGreaterThan(100);
      for (const pt of curve.points) {
        const r = Math.hypot(pt.x - 32, pt.y - 32);
        expect(r, `ripple/${state} exceeded radius bound`).toBeLessThanOrEqual(26.6);
      }
    }
  });

  it('mixes opaque RGB tones linearly without alpha', () => {
    const bg = parseHexRgb('#ffffff');
    const ink = parseHexRgb('#000000');
    expect(mixOpaqueRgb(bg, ink, 0)).toBe('rgb(255,255,255)');
    expect(mixOpaqueRgb(bg, ink, 1)).toBe('rgb(0,0,0)');
    expect(mixOpaqueRgb(bg, ink, 0.16)).toBe('rgb(214,214,214)');

    const amberBg = parseHexRgb('#f59e0b');
    const darkInk = parseHexRgb('#09090b');
    expect(mixOpaqueRgb(amberBg, darkInk, 1)).toBe('rgb(9,9,11)');
    expect(mixOpaqueRgb(amberBg, darkInk, 0)).toBe('rgb(245,158,11)');
  });
});
