import { describe, expect, it } from 'vitest';
import { clock, loadLibrary, packItem, packShape, sanitize, saveLibrary, thin, unpackItem, unpackShape, type SavedItem, type TakeEvent } from '../src/library';
import { SHAPE_N } from '../src/shape';

const take: SavedItem = {
  id: 'a1', kind: 'take', name: 'Take 1', at: 1, preset: 'raster', patch: 'fold=0.2&ratio=1', dur: 5000,
  ev: [[0, 'gOn', 1], [120, 'fold', 0.4], [900, '!clear'], [1500, '!hold', 1], [4000, 'persist', 0.97]],
};

describe('thinning a take', () => {
  it('keeps one event per gap for a control and always the last of a run', () => {
    const drag: TakeEvent[] = Array.from({ length: 50 }, (_, i) => [i * 5, 'fold', i / 100]);
    const out = thin(drag, 33);
    expect(out.length).toBeLessThan(12);
    expect(out[0]).toEqual(drag[0]);
    expect(out.at(-1)).toEqual(drag.at(-1));
  });
  it('treats each control on its own and never drops an action', () => {
    const ev: TakeEvent[] = [[0, 'fold', 0.1], [2, 'zoom', 1.01], [4, '!clear'], [5, '!clear'], [6, 'fold', 0.2]];
    const out = thin(ev, 33);
    expect(out.filter((e) => e[1] === '!clear')).toHaveLength(2);
    expect(out.some((e) => e[1] === 'zoom')).toBe(true);
    expect(out.at(-1)).toEqual([6, 'fold', 0.2]);
  });
});

describe('checking a saved item', () => {
  it('accepts a real take', () => {
    expect(sanitize(take)).toMatchObject({ kind: 'take', dur: 5000, preset: 'raster' });
    expect(sanitize(take)!.ev).toHaveLength(5);
  });
  it('drops events it does not know and clamps values to the control', () => {
    const bad = { ...take, ev: [[10, 'nonsense', 1], [20, 'fold', 99], [30, 'engine', 7], ['x', 'fold', 1], [40, 'persist', 0.9]] };
    const ev = sanitize(bad)!.ev!;
    expect(ev).toEqual([[20, 'fold', 1], [40, 'persist', 0.9]]);
  });
  it('refuses things that are not items', () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize({ kind: 'page', patch: '' })).toBeNull();
    expect(sanitize({ kind: 'take', patch: '' })).toBeNull();
  });
  it('keeps a thumbnail only when it is a small JPEG data address', () => {
    expect(sanitize({ kind: 'sound', patch: '', thumb: 'javascript:alert(1)' })!.thumb).toBeUndefined();
    expect(sanitize({ kind: 'sound', patch: '', thumb: 'data:image/jpeg;base64,AAAA' })!.thumb).toBe('data:image/jpeg;base64,AAAA');
  });
});

describe('the drawn waveform', () => {
  it('survives packing', () => {
    const x = Float32Array.from({ length: SHAPE_N }, (_, i) => Math.sin(i / 20)), y = Float32Array.from({ length: SHAPE_N }, (_, i) => Math.cos(i / 20));
    const back = unpackShape(packShape(x, y))!;
    expect(back.x[100]).toBeCloseTo(x[100], 3);
    expect(back.y[511]).toBeCloseTo(y[511], 3);
  });
  it('is refused at the wrong length', () => expect(unpackShape([1, 2, 3])).toBeNull());
});

describe('links', () => {
  it('carry a take there and back', async () => {
    const packed = await packItem(take);
    expect(packed).toMatch(/^[zj][A-Za-z0-9_-]+$/);
    const back = await unpackItem(packed);
    expect(back).toMatchObject({ kind: 'take', name: 'Take 1', dur: 5000, preset: 'raster' });
    expect(back!.ev).toEqual(take.ev);
  });
  it('give null for text that is not a link', async () => expect(await unpackItem('zthis is not it')).toBeNull());
});

describe('storage', () => {
  it('keeps the list and drops entries that are broken', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(saveLibrary(store, [take])).toBe(true);
    expect(loadLibrary(store)).toHaveLength(1);
    mem.set([...mem.keys()][0], JSON.stringify([take, { kind: 'nope' }, 7]));
    expect(loadLibrary(store)).toHaveLength(1);
    mem.set([...mem.keys()][0], 'not json');
    expect(loadLibrary(store)).toEqual([]);
  });
  it('reports a refusal', () => {
    expect(saveLibrary({ getItem: () => null, setItem: () => { throw new Error('full'); } }, [take])).toBe(false);
  });
});

describe('clock', () => {
  it('formats minutes and seconds', () => { expect(clock(0)).toBe('0:00'); expect(clock(42_400)).toBe('0:42'); expect(clock(125_000)).toBe('2:05'); });
});
