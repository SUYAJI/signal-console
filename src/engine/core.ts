// The state every part of the engine shares: parameters, the signal buffers, and what the reader measured.

import { DEFAULTS, type Params } from '../params';
import { defaultShape, type Shape } from '../shape';

export const NPTS = 4096; // samples of the signal drawn per frame
export const ROWS = 24; // bands the score voice reads from the picture
export const SW = 32; // brightness map, cells across
export const SH = 18; // brightness map, cells down

export interface ChordVoice {
  o: OscillatorNode;
  a: GainNode;
  midi: number;
  lastSet: number;
}

export interface Core {
  /** Where the controls are set. */
  P: Params;
  /** The same values after smoothing. The picture and the sound follow these. */
  S: Params;
  st: {
    hold: boolean;
    muted: boolean;
    phase: number;
    playX: number;
    partInit: boolean;
    lowPerf: boolean;
    PR: number;
    showReader: boolean;
  };
  shape: Shape;
  bufX: Float32Array<ArrayBuffer>;
  bufY: Float32Array<ArrayBuffer>;
  /** Brightness of the 24 bands under the playhead. */
  column: Float32Array;
  /** Brightness map of the whole picture. */
  statMap: Float32Array;
  /** What the reader measured this step. */
  meas: { level: number; cx: number; cy: number; sx: number; sy: number };
  chord: { voices: ChordVoice[]; rootDeg: number | null; names: string[]; midis: number[]; f: BiquadFilterNode | null; out: GainNode | null };
  meter: { peak: number; rms: number; hold: number; clips: number };
}

export function createCore(): Core {
  return {
    P: { ...DEFAULTS },
    S: { ...DEFAULTS },
    st: { hold: false, muted: false, phase: 0, playX: 0, partInit: true, lowPerf: false, PR: Math.min(window.devicePixelRatio || 1, 1.5), showReader: false },
    shape: defaultShape(),
    bufX: new Float32Array(NPTS),
    bufY: new Float32Array(NPTS),
    column: new Float32Array(ROWS),
    statMap: new Float32Array(SW * SH),
    meas: { level: 0, cx: 0.5, cy: 0.5, sx: 0, sy: 0 },
    chord: { voices: [], rootDeg: null, names: ['', '', ''], midis: [0, 0, 0], f: null, out: null },
    meter: { peak: 0, rms: 0, hold: 0, clips: 0 },
  };
}
