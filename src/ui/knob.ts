// A rotary control: drag up and down, scroll, or use the arrow keys. Double-click resets. The artwork is 0.4's.

import type { Instrument } from '../engine/instrument';
import type { KnobSpec } from '../params';

const R = 23, CX = 28, CY = 28, A0 = -225, A1 = 45;
const pt = (deg: number, rad: number): [number, number] => [CX + rad * Math.cos((deg * Math.PI) / 180), CY + rad * Math.sin((deg * Math.PI) / 180)];
const arc = (from: number, to: number, rad: number): string => {
  const [x0, y0] = pt(from, rad), [x1, y1] = pt(to, rad);
  return `M${x0} ${y0} A${rad} ${rad} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};
const KNURL = Array.from({ length: 30 }, (_, i) => {
  const [x0, y0] = pt(i * 12, 15.6), [x1, y1] = pt(i * 12, 17.2);
  return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>`;
}).join('');

export function createKnob(inst: Instrument, spec: KnobSpec, ariaLabel: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'knob';
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', ariaLabel);
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  const detents = (spec.detents ?? []).map((v) => spec.curve.unmap(v));
  const ticks = detents.map((d) => {
    const [x0, y0] = pt(A0 + (A1 - A0) * d, R + 3), [x1, y1] = pt(A0 + (A1 - A0) * d, R + 6.5);
    return `<line class="tick" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke-width="1.2"/>`;
  }).join('');
  // a machined cap: skirt, bevel, domed face with a faint knurl, a white pointer with a lit tip
  el.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">
      <path d="${arc(A0, A1, R)}" fill="none" stroke="#2a2925" stroke-width="3" stroke-linecap="round"/>
      <path class="val" fill="none" stroke-width="3" stroke-linecap="round"/>${ticks}
      <circle cx="28" cy="28" r="19" fill="#090908"/>
      <circle cx="28" cy="28" r="17.6" fill="url(#kbevel)"/>
      <g stroke="#000" stroke-opacity=".5" stroke-width="1">${KNURL}</g>
      <circle cx="28" cy="28" r="15" fill="url(#kdome)" stroke="#34332e" stroke-width=".8"/><circle cx="28" cy="28" r="13.4" fill="none" stroke="rgba(255,255,255,.07)" stroke-width=".8"/><ellipse cx="24.5" cy="21.5" rx="5" ry="2.6" fill="rgba(255,255,255,.05)" transform="rotate(-35 24.5 21.5)"/>
      <g class="ptr"><line x1="28" y1="23" x2="28" y2="15.5" stroke="#f1ede0" stroke-width="1.8" stroke-linecap="round"/><circle cx="28" cy="15" r="1.4" fill="#e9c78f" filter="url(#glow)"/></g></svg>
    <div class="klabel">${spec.label}</div><div class="kval"></div>`;
  const valPath = el.querySelector('.val')!, ptr = el.querySelector('.ptr')!, out = el.querySelector('.kval')!;
  const tickEls = [...el.querySelectorAll('.tick')];
  const origin = spec.bipolar ? 0.5 : 0;
  const SNAP = spec.snap ?? 0.022;
  let raw = 0, caught = -1, applying = false, catchTimer = 0;

  function paint(pos: number, v: number, hit: number): void {
    tickEls.forEach((t, i) => t.classList.toggle('near', i === hit));
    const deg = A0 + (A1 - A0) * pos, dO = A0 + (A1 - A0) * origin;
    valPath.setAttribute('d', Math.abs(pos - origin) < 0.004 ? '' : arc(Math.min(deg, dO), Math.max(deg, dO), R));
    ptr.setAttribute('transform', `rotate(${deg + 90} 28 28)`);
    const text = spec.fmt(v);
    out.textContent = text;
    el.setAttribute('aria-valuetext', text);
    el.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
  }

  /** A hand on the knob: snap to detents, round to steps, and set the parameter. */
  function apply(nr: number): void {
    raw = Math.max(0, Math.min(1, nr));
    let pos = raw, hit = -1;
    detents.forEach((d, i) => { if (Math.abs(raw - d) < SNAP) { pos = d; hit = i; } });
    if (hit !== -1 && hit !== caught) {
      el.classList.add('caught');
      clearTimeout(catchTimer);
      catchTimer = window.setTimeout(() => el.classList.remove('caught'), 140);
    }
    caught = hit;
    let v = hit !== -1 ? spec.detents![hit] : spec.curve.map(pos);
    if (spec.step) v = Math.round(v / spec.step) * spec.step;
    applying = true;
    inst.set(spec.key, v);
    applying = false;
    paint(pos, v, hit);
  }

  /** The parameter changed somewhere else (a program, a link, the same control in another place). */
  function sync(v: number): void {
    raw = Math.max(0, Math.min(1, spec.curve.unmap(v)));
    caught = (spec.detents ?? []).findIndex((d) => Math.abs(d - v) < 1e-9);
    paint(raw, v, caught);
  }
  sync(inst.P[spec.key]);
  inst.onParam((key, v) => { if (key === spec.key && !applying) sync(v); });

  let sy = 0, sr = 0, act: number | null = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.focus();
    act = e.pointerId; sy = e.clientY; sr = raw;
    el.classList.add('hold');
    try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === act) apply(sr + (sy - e.clientY) * (e.shiftKey ? 0.0012 : 0.0055)); });
  const end = (e: PointerEvent): void => { if (e.pointerId === act) { act = null; el.classList.remove('hold'); } };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('dblclick', () => { inst.set(spec.key, spec.def); });
  el.addEventListener('wheel', (e) => { e.preventDefault(); apply(raw - Math.sign(e.deltaY) * (e.shiftKey ? 0.003 : 0.015)); }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const st = e.shiftKey ? 0.004 : 0.02;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); apply(raw + st); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); apply(raw - st); }
    else if (e.key === 'Home') { e.preventDefault(); apply(0); }
    else if (e.key === 'End') { e.preventDefault(); apply(1); }
  });
  return el;
}
