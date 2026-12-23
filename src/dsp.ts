// Small numeric helpers shared by the picture and the sound.

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** HSV to RGB, each channel 0..1. */
export function hsv(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

/** The wavefolder: blends a signal toward a sine of itself as `f` rises. Used for the sound and for the silent preview. */
export function fold(v: number, f: number): number {
  const w = Math.sin(v * 1.5707963 * (1 + f * 5));
  const m = Math.min(1, f * 4);
  return v + (w - v) * m;
}

/** WaveShaper curve for the wavefolder at amount `f`. */
export function foldCurve(f: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fold((i / (n - 1)) * 2 - 1, f);
  return c;
}

/** WaveShaper curve for the output soft limiter. */
export function softClipCurve(): Float32Array<ArrayBuffer> {
  const n = 4096;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 4 - 2;
    c[i] = (Math.tanh(x * 1.2) / Math.tanh(2.4)) * 0.98;
  }
  return c;
}
