// Pitch and scale math. Everything here is pure, so it can be tested without a browser.

export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface Scale {
  name: string;
  label: string;
  steps: readonly number[];
}

export const SCALES: readonly Scale[] = [
  { name: 'MAJOR', label: 'major', steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: 'MINOR', label: 'minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'DORIAN', label: 'dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: 'PENTA', label: 'pentatonic', steps: [0, 2, 4, 7, 9] },
  { name: 'CHROM', label: 'chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f: number): number => 12 * Math.log2(f / 440) + 69;

export const pitchClass = (m: number): string => NOTES[((Math.round(m) % 12) + 12) % 12];
export const noteName = (m: number): string => pitchClass(m) + (Math.floor(Math.round(m) / 12) - 1);

/** A frequency as the nearest note, with cents when it is more than 3 cents off. */
export function freqName(f: number): string {
  const m = freqToMidi(f);
  const r = Math.round(m);
  const c = Math.round((m - r) * 100);
  return noteName(r) + (Math.abs(c) > 3 ? (c > 0 ? '+' : '') + c : '');
}

/** MIDI note of a scale degree counted from `root`. Degrees below zero and above the scale length wrap by octave. */
export function degToMidi(root: number, scale: number, deg: number): number {
  const st = SCALES[scale].steps;
  const n = st.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return root + 12 * oct + st[idx];
}

/** Chord tones around a root degree: a diatonic triad stacked in thirds, over three octaves. */
export function chordTones(root: number, scale: number, rootDeg: number): number[] {
  const st = SCALES[scale].steps;
  const out: number[] = [];
  const offsets = st.length === 12 ? null : [0, 2, 4];
  for (let o = -1; o <= 1; o++) {
    if (offsets) offsets.forEach((d) => out.push(degToMidi(root, scale, rootDeg + d + o * st.length)));
    else [0, 4, 7].forEach((s) => out.push(degToMidi(root, scale, rootDeg) + s + 12 * o));
  }
  return out;
}

/** "D pentatonic" */
export const keyLabel = (root: number, scale: number): string => pitchClass(root) + ' ' + SCALES[scale].label;
