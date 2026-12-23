// Programs: starting configurations. Every control stays live after one is loaded.

import type { Params } from './params';

export interface Preset {
  id: string;
  name: string;
  p: Partial<Params>;
}

export const PRESETS: Preset[] = [
  { id: 'lissajous', name: 'Lissajous', p: { engine: 0, detail: 0.5, energy: 0.5, inject: 1, source: 0, ratio: 1.5, drift: 0.12, fold: 0, size: 0.6, pitch: 110,
      persist: 0.955, zoom: 1.012, rotate: 0.006, grow: 0, blur: 0.15, hue: 0.08, shift: 0.004, mirror: 0,
      root: 48, scale: 0, cons: 1, glide: 0.12, vBeam: 0.6, vChord: 0.5, vScore: 0, sweep: 0.25, tone: 12000, echo: 1, gTempo: 84, gVary: 0.35 } },
  { id: 'caustic', name: 'Caustic', p: { engine: 1, detail: 0.44, energy: 0.55, inject: 0.75, source: 0, ratio: 4 / 3, drift: 0.2, fold: 0, size: 0.8, pitch: 110,
      persist: 0.9, zoom: 1.0, rotate: 0, grow: 0.8, blur: 0.1, hue: 0.5, shift: 0.002, mirror: 0,
      root: 50, scale: 3, cons: 1, glide: 0.3, vBeam: 0.25, vChord: 0.45, vScore: 0.5, sweep: 0.35, tone: 6000, echo: 1, gTempo: 80, gVary: 0.3 } },
  { id: 'raster', name: 'Raster', p: { engine: 2, detail: 0.22, energy: 0.6, inject: 0.8, source: 0, ratio: 1, drift: 0.25, fold: 0.2, size: 0.8, pitch: 110,
      persist: 0.92, zoom: 1.0, rotate: 0, grow: 0, blur: 0.08, hue: 0.95, shift: 0, mirror: 0,
      root: 45, scale: 2, cons: 0.5, glide: 0.02, vBeam: 0.7, vChord: 0.3, vScore: 0, sweep: 0.6, tone: 9000, echo: 0, gTempo: 88, gVary: 0.5 } },
  { id: 'murmuration', name: 'Murmuration', p: { engine: 3, detail: 0.53, energy: 0.5, inject: 0.87, source: 0, ratio: 2, drift: 0.08, fold: 0, size: 0.7, pitch: 110,
      persist: 0.95, zoom: 1.02, rotate: 0.003, grow: -0.6, blur: 0.16, hue: 0.62, shift: 0.003, mirror: 0,
      root: 43, scale: 1, cons: 1, glide: 0.6, vBeam: 0.2, vChord: 0.6, vScore: 0.15, sweep: 0.15, tone: 5000, echo: 1, gTempo: 78, gVary: 0.25 } },
  { id: 'bloom', name: 'Bloom', p: { engine: 0, detail: 0.3, energy: 0.5, inject: 0.9, source: 0, ratio: 1.25, drift: 0.3, fold: 0.15, size: 0.5, pitch: 110,
      persist: 0.95, zoom: 1.025, rotate: 0.02, grow: 0, blur: 0.05, hue: 0.1, shift: 0.01, mirror: 0,
      root: 48, scale: 4, cons: 0.7, glide: 0.08, vBeam: 0.5, vChord: 0.35, vScore: 0, sweep: 0.25, tone: 10000, echo: 1, gTempo: 86, gVary: 0.45 } },
  { id: 'signature', name: 'Signature', p: { engine: 0, detail: 0.45, energy: 0.5, inject: 1, source: 1, ratio: 1, drift: 0.05, fold: 0, size: 0.75, pitch: 110,
      persist: 0.96, zoom: 1.01, rotate: -0.004, grow: 0, blur: 0.2, hue: 0.02, shift: 0.001, mirror: 0,
      root: 53, scale: 0, cons: 1, glide: 0.2, vBeam: 0.4, vChord: 0.5, vScore: 0.25, sweep: 0.2, tone: 8000, echo: 1, gTempo: 82, gVary: 0.35 } },
];
