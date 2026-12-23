import { describe, expect, it } from 'vitest';
import { SHAPE_N, defaultShape, sampleShape, strokeToShape } from '../src/shape';
import { fold } from '../src/dsp';

const circle = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [0.5 + 0.2 * Math.cos((i / n) * 2 * Math.PI), 0.5 + 0.3 * Math.sin((i / n) * 2 * Math.PI)]);

describe('the drawn shape', () => {
  it('refuses a stroke too short to be a shape', () => expect(strokeToShape(circle(5), 16 / 9)).toBeNull());
  it('is centered and scaled so its peak is 1', () => {
    const s = strokeToShape(circle(60), 16 / 9)!;
    expect(s.x).toHaveLength(SHAPE_N);
    const mean = (a: Float32Array): number => a.reduce((t, v) => t + v, 0) / a.length;
    expect(mean(s.x)).toBeCloseTo(0, 4);
    expect(mean(s.y)).toBeCloseTo(0, 4);
    const peak = Math.max(...[...s.x, ...s.y].map(Math.abs));
    expect(peak).toBeCloseTo(1, 5);
  });
  it('reads a looping table with interpolation', () => {
    const { x } = defaultShape();
    expect(sampleShape(x, 0)).toBeCloseTo(x[0], 9);
    expect(sampleShape(x, 1.25)).toBeCloseTo(sampleShape(x, 0.25), 9);
    expect(sampleShape(x, 0.5 / SHAPE_N)).toBeCloseTo((x[0] + x[1]) / 2, 9);
  });
});

describe('the wavefolder', () => {
  it('leaves the signal alone at zero', () => { for (const v of [-1, -0.3, 0, 0.6, 1]) expect(fold(v, 0)).toBe(v); });
  it('stays within -1..1', () => { for (let v = -1; v <= 1; v += 0.05) for (const f of [0.1, 0.5, 1]) expect(Math.abs(fold(v, f))).toBeLessThanOrEqual(1.0001); });
});
