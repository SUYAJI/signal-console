import { describe, expect, it } from 'vitest';
import { chordTones, degToMidi, freqName, keyLabel, midiToFreq, noteName } from '../src/harmony';

describe('harmony', () => {
  it('converts notes and frequencies', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(57)).toBeCloseTo(220, 9);
    expect(noteName(60)).toBe('C4');
    expect(noteName(48)).toBe('C3');
    expect(freqName(110)).toBe('A2');
    expect(freqName(112)).toBe('A2+31');
  });
  it('walks a scale by degree, wrapping by octave in both directions', () => {
    expect(degToMidi(48, 0, 0)).toBe(48); // C major, C
    expect(degToMidi(48, 0, 2)).toBe(52); // E
    expect(degToMidi(48, 0, 7)).toBe(60); // the octave
    expect(degToMidi(48, 0, -1)).toBe(47); // B below
    expect(degToMidi(50, 3, 5)).toBe(62); // D pentatonic has five notes, so degree 5 is the octave
  });
  it('builds a triad in thirds over three octaves', () => {
    expect(chordTones(48, 0, 0)).toEqual([36, 40, 43, 48, 52, 55, 60, 64, 67]);
    expect(chordTones(48, 1, 0).slice(3, 6)).toEqual([48, 51, 55]); // C minor
  });
  it('falls back to a major triad in the chromatic scale', () => {
    expect(chordTones(48, 4, 0).slice(3, 6)).toEqual([48, 52, 55]);
  });
  it('labels a key', () => expect(keyLabel(50, 3)).toBe('D pentatonic'));
});
