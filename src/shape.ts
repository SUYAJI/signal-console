// The drawn waveform: one closed stroke becomes two looping signals (x and y).

export const SHAPE_N = 512;

export interface Shape {
  x: Float32Array<ArrayBuffer>;
  y: Float32Array<ArrayBuffer>;
}

/** The shape the Signature program starts with. */
export function defaultShape(): Shape {
  const x = new Float32Array(SHAPE_N);
  const y = new Float32Array(SHAPE_N);
  for (let i = 0; i < SHAPE_N; i++) {
    const t = (i / SHAPE_N) * Math.PI * 2;
    x[i] = 0.9 * Math.pow(Math.sin(t), 3);
    y[i] = 0.75 * Math.cos(t) - 0.3 * Math.cos(2 * t) - 0.12 * Math.cos(3 * t) - 0.05 * Math.cos(4 * t);
  }
  return { x, y };
}

/** Linear-interpolated read of a looping table at phase `u` (in cycles). */
export function sampleShape(arr: Float32Array, u: number): number {
  const f = (((u % 1) + 1) % 1) * SHAPE_N;
  const i = Math.floor(f);
  const k = f - i;
  return arr[i] * (1 - k) + arr[(i + 1) % SHAPE_N] * k;
}

/**
 * Turn a stroke drawn on the picture (points in 0..1, y down) into a shape:
 * closed, resampled at even arc length, centered, and scaled so its peak is 1.
 * Returns null when the stroke is too short to be a shape.
 */
export function strokeToShape(stroke: ReadonlyArray<readonly [number, number]>, aspect: number): Shape | null {
  if (stroke.length < 8) return null;
  const clampSig = (v: number): number => Math.max(-1, Math.min(1, v));
  const sig = stroke.map(([u, v]) => [clampSig(((u * 2 - 1) * aspect) / 0.92), clampSig((1 - v * 2) / 0.92)] as [number, number]);
  sig.push(sig[0]);
  const len = [0];
  for (let i = 1; i < sig.length; i++) len.push(len[i - 1] + Math.hypot(sig[i][0] - sig[i - 1][0], sig[i][1] - sig[i - 1][1]));
  const total = len[len.length - 1] || 1;
  const x = new Float32Array(SHAPE_N);
  const y = new Float32Array(SHAPE_N);
  let j = 0;
  for (let i = 0; i < SHAPE_N; i++) {
    const d = (i / SHAPE_N) * total;
    while (j < len.length - 2 && len[j + 1] < d) j++;
    const k = (d - len[j]) / (len[j + 1] - len[j] || 1);
    x[i] = sig[j][0] + (sig[j + 1][0] - sig[j][0]) * k;
    y[i] = sig[j][1] + (sig[j + 1][1] - sig[j][1]) * k;
  }
  let mx = 0;
  let my = 0;
  for (let i = 0; i < SHAPE_N; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= SHAPE_N;
  my /= SHAPE_N;
  let pk = 1e-6;
  for (let i = 0; i < SHAPE_N; i++) {
    x[i] -= mx;
    y[i] -= my;
    pk = Math.max(pk, Math.abs(x[i]), Math.abs(y[i]));
  }
  for (let i = 0; i < SHAPE_N; i++) {
    x[i] /= pk;
    y[i] /= pk;
  }
  return { x, y };
}
