// The parameter registry: every control the instrument has is declared once here.
// The interface, the programs, patch links and the tests all read from this file.

import { SCALES, freqName, noteName } from './harmony';

export const RATIOS: ReadonlyArray<readonly [number, number]> = [
  [1, 2], [2, 3], [3, 4], [1, 1], [5, 4], [4, 3], [3, 2], [5, 3], [2, 1], [5, 2], [3, 1], [4, 1],
];
export const ENGINES = ['FIGURE', 'WAVES', 'RASTER', 'FLOW'] as const;
export const ENGINE_LABELS = ['Figure', 'Waves', 'Raster', 'Flow'] as const;

export const DEFAULTS = {
  // program: which engine turns the signal into light, and how
  engine: 0, detail: 0.5, energy: 0.5, inject: 1,
  // beam
  ratio: 1.5, drift: 0.12, fold: 0, size: 0.6, pitch: 110, source: 0,
  // loop
  persist: 0.955, zoom: 1.012, rotate: 0.006, grow: 0, mirror: 0, hue: 0.08, shift: 0.004, blur: 0.15,
  // harmony
  root: 48, scale: 0, cons: 1, glide: 0.12,
  // voices
  vBeam: 0.6, vChord: 0.5, vScore: 0.0, sweep: 0.25,
  // out
  master: 0.6, tone: 12000, echo: 1,
  // groove
  gOn: 0, gLevel: 0.5, gTempo: 82, gVary: 0.35, gSwing: 0.58, gDub: 0.5, gSpace: 0.4,
  // where the loop is centered on the picture
  cx: 0.5, cy: 0.5,
};
export type Params = typeof DEFAULTS;
export type ParamKey = keyof Params;
export const PARAM_KEYS = Object.keys(DEFAULTS) as ParamKey[];

/** Switches and stepped values jump; everything else glides toward its target. */
export const NO_SLEW: ReadonlySet<ParamKey> = new Set<ParamKey>(['source', 'mirror', 'scale', 'echo', 'root', 'engine', 'gOn', 'gTempo']);

/** Maps a control position (0..1) to a value and back. */
export interface Curve {
  map(x: number): number;
  unmap(v: number): number;
  min: number;
  max: number;
}
export const lin = (a: number, b: number): Curve => ({ map: (x) => a + (b - a) * x, unmap: (v) => (v - a) / (b - a), min: a, max: b });
export const logr = (a: number, b: number): Curve => ({ map: (x) => a * Math.pow(b / a, x), unmap: (v) => Math.log(v / a) / Math.log(b / a), min: a, max: b });
/** Bipolar: zero in the middle, finer near zero. */
export const bip = (m: number): Curve => ({
  map: (x) => { const u = 2 * x - 1; return Math.sign(u) * u * u * m; },
  unmap: (v) => 0.5 + 0.5 * Math.sign(v) * Math.sqrt(Math.abs(v) / m),
  min: -m, max: m,
});

export interface KnobSpec {
  kind: 'knob';
  key: ParamKey;
  label: string;
  curve: Curve;
  def: number;
  fmt: (v: number) => string;
  detents?: number[];
  bipolar?: boolean;
  step?: number;
  snap?: number;
}
export interface SegSpec {
  kind: 'seg';
  key: ParamKey;
  label: string;
  options: ReadonlyArray<readonly [string, number]>;
}
export type ControlSpec = KnobSpec | SegSpec;

const f2 = (v: number): string => v.toFixed(2);
const f3 = (v: number): string => v.toFixed(3);
export const ratioLabel = (v: number): string => {
  for (const [a, b] of RATIOS) if (Math.abs(v - a / b) < 0.0015) return a + ':' + b;
  return v.toFixed(3);
};
export const consLabel = (v: number): string => (v < 0.02 ? 'free' : v > 0.66 ? 'chord' : v > 0.33 ? 'scale' : v > 0.08 ? 'semi' : 'loose');
export const toneLabel = (v: number): string => (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz');

const K = (key: ParamKey, label: string, curve: Curve, fmt: (v: number) => string, extra: Partial<KnobSpec> = {}): KnobSpec =>
  ({ kind: 'knob', key, label, curve, def: DEFAULTS[key], fmt, ...extra });
const G = (key: ParamKey, label: string, options: ReadonlyArray<readonly [string, number]>): SegSpec => ({ kind: 'seg', key, label, options });

export const CONTROLS: Partial<Record<ParamKey, ControlSpec>> = {
  engine: G('engine', 'Type', ENGINES.map((n, i) => [n, i] as const)),
  detail: K('detail', 'Detail', lin(0, 1), f2),
  energy: K('energy', 'Energy', lin(0, 1), f2),
  inject: K('inject', 'Inject', lin(0.1, 2), f2, { detents: [1] }),

  ratio: K('ratio', 'Ratio', logr(0.5, 4), ratioLabel, { detents: RATIOS.map(([a, b]) => a / b), snap: 0.018 }),
  drift: K('drift', 'Drift', bip(3), (v) => (v >= 0 ? '+' : '') + v.toFixed(2) + ' Hz', { detents: [0], bipolar: true }),
  fold: K('fold', 'Fold', lin(0, 1), f2),
  size: K('size', 'Size', lin(0.02, 1), f2),
  pitch: K('pitch', 'Pitch', logr(40, 880), (v) => Math.round(v) + ' Hz ' + freqName(v), { detents: [55, 110, 220, 440], snap: 0.012 }),
  source: G('source', 'Source', [['OSC', 0], ['DRAWN', 1]]),

  persist: K('persist', 'Persist', lin(0.7, 0.995), f3),
  zoom: K('zoom', 'Zoom', logr(0.9, 1.12), f3, { detents: [1] }),
  rotate: K('rotate', 'Rotate', bip(0.09), (v) => ((v * 180) / Math.PI).toFixed(2) + '°', { detents: [0], bipolar: true }),
  grow: K('grow', 'Edges', bip(4), (v) => (Math.abs(v) < 0.005 ? 'off' : (v > 0 ? 'grow ' : 'erode ') + Math.abs(v).toFixed(2)), { detents: [0], bipolar: true }),
  hue: K('hue', 'Hue', lin(0, 1), f2),
  shift: K('shift', 'Shift', bip(0.05), (v) => (v * 360).toFixed(1) + '°/step', { detents: [0], bipolar: true }),
  blur: K('blur', 'Blur', lin(0, 1), f2),
  mirror: G('mirror', 'Mirror', [['OFF', 0], ['ON', 1]]),

  root: K('root', 'Root', lin(36, 60), (v) => noteName(v), { step: 1 }),
  cons: K('cons', 'Conson.', lin(0, 1), consLabel, { detents: [0.5, 0.2] }),
  glide: K('glide', 'Glide', logr(0.005, 1.5), (v) => (v < 0.01 ? 'snap' : v.toFixed(2) + ' s')),
  scale: G('scale', 'Scale', SCALES.map((s, i) => [s.name, i] as const)),

  vBeam: K('vBeam', 'Beam', lin(0, 1), f2),
  vChord: K('vChord', 'Chord', lin(0, 1), f2),
  vScore: K('vScore', 'Score', lin(0, 1), f2),
  sweep: K('sweep', 'Sweep', lin(0, 1.2), (v) => (v < 0.001 ? 'held' : v.toFixed(2) + ' /s'), { detents: [0] }),

  gOn: G('gOn', 'Run', [['OFF', 0], ['ON', 1]]),
  gLevel: K('gLevel', 'Level', lin(0, 1), f2),
  gTempo: K('gTempo', 'Tempo', lin(78, 88), (v) => Math.round(v) + ' bpm', { step: 1 }),
  gVary: K('gVary', 'Vary', lin(0, 1), f2),
  gSwing: K('gSwing', 'Swing', lin(0.5, 0.68), (v) => Math.round(v * 100) + '%'),
  gDub: K('gDub', 'Dub', lin(0, 1), f2),
  gSpace: K('gSpace', 'Space', lin(0, 1), f2),

  master: K('master', 'Level', lin(0, 1), f2),
  tone: K('tone', 'Tone', logr(800, 16000), toneLabel),
  echo: G('echo', 'Echo', [['LINKED', 1], ['OFF', 0]]),
};

export type ViewKind = 'field' | 'wave' | 'grid' | 'harm' | 'bars' | 'groove' | 'meter';

export interface ModuleSpec {
  id: string;
  name: string;
  role: string;
  /** The controls kept on the performance strip. */
  strip: ParamKey[];
  /** Every control of the module. The panel shows the ones that are not on the strip. */
  all: ParamKey[];
  view: ViewKind;
  note: string;
  /** Beam also has the "Draw a shape" action. */
  draw?: boolean;
}

export const MODULES: ModuleSpec[] = [
  {
    id: 'program', name: 'Engine', role: 'Which engine turns the signal into light. All four feed the same loop.',
    strip: ['detail', 'energy'], all: ['engine', 'detail', 'energy', 'inject'], view: 'field',
    note: "What the engine hands to the loop this frame. FIGURE draws the signal as points, WAVES radiates ripples from it, RASTER weaves it as scanlines, FLOW sends particles chasing it along the loop's contours.",
  },
  {
    id: 'beam', name: 'Beam', role: 'Two signals draw the figure. X plays left, Y plays right.',
    strip: ['ratio', 'fold'], all: ['ratio', 'drift', 'fold', 'size', 'pitch', 'source'], view: 'wave', draw: true,
    note: 'Four cycles of each signal, read from the audio that is playing.',
  },
  {
    id: 'loop', name: 'Loop', role: 'The last frame, moved and fed back. Its trails are the echoes you hear.',
    strip: ['persist', 'zoom', 'rotate'], all: ['persist', 'zoom', 'rotate', 'grow', 'hue', 'shift', 'blur', 'mirror'], view: 'grid',
    note: "The grid shows where each pixel's content was 40 steps ago. The reader measures this image.",
  },
  {
    id: 'harmony', name: 'Harmony', role: 'Where the image sits and how wide it is choose the notes.',
    strip: ['root'], all: ['root', 'cons', 'glide', 'scale'], view: 'harm',
    note: 'The brightness map the reader sees. Height of the centroid picks the root degree, width places the upper voices.',
  },
  {
    id: 'voices', name: 'Voices', role: 'Three ways the same image is heard.',
    strip: ['sweep'], all: ['vBeam', 'vChord', 'vScore', 'sweep'], view: 'bars',
    note: 'The column under the playhead, one sine per band, tuned to the Harmony scale. Low notes at the bottom.',
  },
  {
    id: 'groove', name: 'Groove', role: 'A quiet half-time dub pulse under the voices. Kick and sub follow the harmony.',
    strip: ['gOn'], all: ['gOn', 'gLevel', 'gTempo', 'gVary', 'gSwing', 'gDub', 'gSpace'], view: 'groove',
    note: 'This bar as it is being played. Kick on one, rim on the half bar; Vary chooses the rest each bar. While the groove runs, the score playhead locks to whole bars.',
  },
  {
    id: 'out', name: 'Out', role: 'Level, tone and the echo.',
    strip: ['master', 'tone'], all: ['master', 'tone', 'echo'], view: 'meter',
    note: 'Output level over the last few seconds, after the soft limiter and before Level. The line is 0 dBFS; the limiter keeps peaks under it.',
  },
];
