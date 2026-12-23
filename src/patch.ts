// A patch is every parameter value. It travels in the page address so a sound and picture can be shared as a link.

import { DEFAULTS, PARAM_KEYS, CONTROLS, type ParamKey, type Params } from './params';

/** Not part of a patch: the groove only starts from a click, because browsers will not start sound without one. */
const SKIP: ReadonlySet<ParamKey> = new Set<ParamKey>(['gOn']);

const round = (v: number): number => Number(v.toPrecision(6));

/** `ratio=1.5&fold=0.2...`, listing only what differs from the defaults. */
export function encodePatch(p: Params): string {
  const parts: string[] = [];
  for (const k of PARAM_KEYS) {
    if (SKIP.has(k)) continue;
    if (Math.abs(p[k] - DEFAULTS[k]) < 1e-9) continue;
    parts.push(k + '=' + round(p[k]));
  }
  return parts.join('&');
}

/** Reads a patch string. Unknown names and values outside a control's range are ignored or clamped. */
export function decodePatch(s: string): Partial<Params> {
  const out: Partial<Params> = {};
  for (const part of s.split('&')) {
    const [k, raw] = part.split('=');
    if (!k || raw === undefined || !(k in DEFAULTS)) continue;
    const key = k as ParamKey;
    if (SKIP.has(key)) continue;
    let v = Number(raw);
    if (!Number.isFinite(v)) continue;
    const c = CONTROLS[key];
    if (c?.kind === 'knob') v = Math.max(c.curve.min, Math.min(c.curve.max, v));
    else if (c?.kind === 'seg') { if (!c.options.some(([, o]) => o === v)) continue; }
    else v = Math.max(0, Math.min(1, v));
    out[key] = v;
  }
  return out;
}
