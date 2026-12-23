// A switch with a few named positions.

import type { Instrument } from '../engine/instrument';
import type { SegSpec } from '../params';

export function createSegmented(inst: Instrument, spec: SegSpec, ariaLabel: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'segwrap';
  const seg = document.createElement('div');
  seg.className = 'seg';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', ariaLabel);
  const btns = spec.options.map(([name, v]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.addEventListener('click', () => inst.set(spec.key, v));
    seg.appendChild(b);
    return [b, v] as const;
  });
  const sync = (v: number): void => btns.forEach(([b, o]) => b.setAttribute('aria-pressed', String(o === v)));
  sync(inst.P[spec.key]);
  inst.onParam((key, v) => { if (key === spec.key) sync(v); });
  const label = document.createElement('div');
  label.className = 'klabel';
  label.textContent = spec.label;
  wrap.append(seg, label);
  return wrap;
}
