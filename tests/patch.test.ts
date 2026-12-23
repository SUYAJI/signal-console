import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/params';
import { decodePatch, encodePatch } from '../src/patch';

describe('patch links', () => {
  it('are empty for the defaults', () => expect(encodePatch({ ...DEFAULTS })).toBe(''));
  it('round trip', () => {
    const p = { ...DEFAULTS, ratio: 2.5, fold: 0.37, scale: 2, engine: 3, rotate: -0.004, cx: 0.7 };
    expect({ ...DEFAULTS, ...decodePatch(encodePatch(p)) }).toEqual(p);
  });
  it('leave the groove switch out, because sound cannot start without a click', () => {
    expect(encodePatch({ ...DEFAULTS, gOn: 1 })).toBe('');
    expect(decodePatch('gOn=1')).toEqual({});
  });
  it('ignore names they do not know and values that are not numbers', () => {
    expect(decodePatch('nope=3&fold=abc&=1&ratio')).toEqual({});
  });
  it('clamp values to the range of the control', () => {
    expect(decodePatch('fold=9')).toEqual({ fold: 1 });
    expect(decodePatch('pitch=5')).toEqual({ pitch: 40 });
  });
  it('refuse a switch position that does not exist', () => expect(decodePatch('scale=7')).toEqual({}));
});
