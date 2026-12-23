import { describe, expect, it } from 'vitest';
import { CONTROLS, DEFAULTS, MODULES, PARAM_KEYS, bip, lin, logr, ratioLabel } from '../src/params';
import { PRESETS } from '../src/presets';

describe('curves', () => {
  it.each([['lin', lin(0.1, 2)], ['logr', logr(40, 880)], ['bip', bip(3)]] as const)('%s maps and unmaps back', (_, c) => {
    for (const x of [0, 0.1, 0.25, 0.5, 0.75, 1]) expect(c.unmap(c.map(x))).toBeCloseTo(x, 9);
    expect(c.map(0)).toBeCloseTo(c.min, 9);
    expect(c.map(1)).toBeCloseTo(c.max, 9);
  });
  it('bipolar curves are zero in the middle', () => expect(bip(4).map(0.5)).toBe(0));
});

describe('the registry', () => {
  it('has a control for every parameter except the loop center', () => {
    const missing = PARAM_KEYS.filter((k) => !CONTROLS[k]);
    expect(missing).toEqual(['cx', 'cy']);
  });
  it('puts every control in exactly one module panel', () => {
    const placed = MODULES.flatMap((m) => m.all);
    expect([...placed].sort()).toEqual(Object.keys(CONTROLS).sort());
    expect(new Set(placed).size).toBe(placed.length);
  });
  it('only puts a module\'s own controls on its strip', () => {
    for (const m of MODULES) for (const k of m.strip) expect(m.all).toContain(k);
  });
  it('keeps every default inside its control\'s range', () => {
    for (const k of PARAM_KEYS) {
      const c = CONTROLS[k];
      if (c?.kind === 'knob') { expect(DEFAULTS[k]).toBeGreaterThanOrEqual(c.curve.min); expect(DEFAULTS[k]).toBeLessThanOrEqual(c.curve.max); }
      if (c?.kind === 'seg') expect(c.options.map(([, v]) => v)).toContain(DEFAULTS[k]);
    }
  });
  it('names the simple ratios', () => {
    expect(ratioLabel(1.5)).toBe('3:2');
    expect(ratioLabel(4 / 3)).toBe('4:3');
    expect(ratioLabel(1.37)).toBe('1.370');
  });
});

describe('programs', () => {
  it('there are six, with unique ids', () => {
    expect(PRESETS).toHaveLength(6);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(6);
  });
  it('only use parameters that exist, with values their controls can reach', () => {
    for (const pr of PRESETS) for (const [k, v] of Object.entries(pr.p)) {
      expect(PARAM_KEYS, `${pr.id}.${k}`).toContain(k);
      const c = CONTROLS[k as keyof typeof CONTROLS];
      if (c?.kind === 'knob') { expect(v, `${pr.id}.${k}`).toBeGreaterThanOrEqual(c.curve.min); expect(v, `${pr.id}.${k}`).toBeLessThanOrEqual(c.curve.max); }
      if (c?.kind === 'seg') expect(c.options.map(([, o]) => o), `${pr.id}.${k}`).toContain(v);
    }
  });
});
