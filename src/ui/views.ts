// The live views inside the module panels. Each shows what that part of the instrument is doing right now.
// `grid` and `field` are drawn by the renderer on the GPU; the rest are drawn here in 2D.

import type { Instrument } from '../engine/instrument';
import type { View } from '../engine/renderer';
import { NPTS, ROWS, SW, SH } from '../engine/core';
import type { ViewKind } from '../params';
import { degToMidi, noteName } from '../harmony';
import { clamp01 } from '../dsp';

const MONO = '"Martian Mono", ui-monospace, monospace';
const db = (lin: number): string => (lin > 0.0005 ? (20 * Math.log10(lin)).toFixed(1) : '-inf');

export function createView(inst: Instrument, kind: ViewKind, canvas: HTMLCanvasElement, visible: () => boolean): View {
  canvas.width = 448;
  canvas.height = 196;
  const c2 = canvas.getContext('2d')!;
  const w = canvas.width, h = canvas.height;
  const { core, groove } = inst;
  const { P, S, bufX, bufY, column, statMap, meas, chord, meter } = core;
  const view: View = { kind, canvas, ctx: c2, visible };
  const clear = (): void => { c2.fillStyle = '#000'; c2.fillRect(0, 0, w, h); };

  if (kind === 'wave') view.draw = () => {
    clear();
    const rate = inst.audio.ctx?.sampleRate ?? 48000;
    const span = Math.min(NPTS, Math.round((4 * rate) / Math.max(20, S.pitch))), n = 600;
    ([[bufX, h * 0.27, '#e9c78f', 'x · left'], [bufY, h * 0.73, '#9fc7a0', 'y · right']] as const).forEach(([buf, mid, col, lab]) => {
      c2.strokeStyle = '#222'; c2.lineWidth = 1; c2.beginPath(); c2.moveTo(0, mid); c2.lineTo(w, mid); c2.stroke();
      c2.strokeStyle = col; c2.lineWidth = 1.5; c2.beginPath();
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * w, y = mid - buf[NPTS - span + Math.floor((i / (n - 1)) * (span - 1))] * h * 0.22;
        if (i) c2.lineTo(x, y); else c2.moveTo(x, y);
      }
      c2.stroke();
      c2.fillStyle = '#8f8c82'; c2.font = `15px ${MONO}`; c2.fillText(lab, 8, mid - h * 0.15);
    });
  };

  if (kind === 'bars') view.draw = () => {
    clear();
    const bh = h / ROWS;
    for (let i = 0; i < ROWS; i++) {
      const a = column[i], y = h - (i + 1) * bh;
      c2.fillStyle = '#1b1b18'; c2.fillRect(0, y + 1, w, bh - 2);
      c2.fillStyle = `rgba(233,228,211,${0.25 + 0.75 * a})`; c2.fillRect(0, y + 1, w * a, bh - 2);
    }
    c2.fillStyle = '#8f8c82'; c2.font = `14px ${MONO}`;
    c2.fillText(noteName(degToMidi(P.root, P.scale, ROWS - 9)), w - 56, 16);
    c2.fillText(noteName(degToMidi(P.root, P.scale, -8)), w - 56, h - 6);
  };

  if (kind === 'harm') view.draw = () => {
    clear();
    const cw = w / SW, ch = h / SH;
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
      const a = Math.min(1, statMap[j * SW + i] * 2.5);
      if (a > 0.01) { c2.fillStyle = `rgba(233,228,211,${a})`; c2.fillRect(i * cw, h - (j + 1) * ch, cw - 0.5, ch - 0.5); }
    }
    const px = meas.cx * w, py = (1 - meas.cy) * h;
    c2.strokeStyle = '#e9c78f'; c2.lineWidth = 1.5;
    c2.strokeRect(px - meas.sx * w, py - meas.sy * h, meas.sx * 2 * w, meas.sy * 2 * h);
    c2.beginPath(); c2.moveTo(px - 8, py); c2.lineTo(px + 8, py); c2.moveTo(px, py - 8); c2.lineTo(px, py + 8); c2.stroke();
    c2.fillStyle = '#dcd9d0'; c2.font = `16px ${MONO}`;
    c2.fillText(chord.names.join('  '), 8, 22);
    c2.fillStyle = '#8f8c82'; c2.font = `12px ${MONO}`;
    c2.fillText(`level ${meas.level.toFixed(3)}  width ${meas.sx.toFixed(2)}  height ${meas.cy.toFixed(2)}`, 8, h - 8);
  };

  if (kind === 'groove') view.draw = () => {
    clear();
    const rows = [['k', 'kick'], ['r', 'rim'], ['h', 'hat'], ['s', 'shkr']] as const;
    const cw = (w - 60) / 16, rh = (h - 30) / rows.length, cur = groove.on ? groove.curStep() : -1;
    c2.font = `12px ${MONO}`;
    rows.forEach(([key, lab], j) => {
      const y = 22 + j * rh;
      c2.fillStyle = '#8f8c82'; c2.fillText(lab, 6, y + rh * 0.65);
      for (let i = 0; i < 16; i++) {
        const x = 56 + i * cw, step = groove.pattern?.[i];
        const val = step ? (step[key] || (key === 'h' && step.o ? 0.8 : 0)) : 0;
        c2.fillStyle = i === cur ? '#2c2a24' : i % 4 === 0 ? '#161614' : '#0e0e0d'; c2.fillRect(x + 1, y + 2, cw - 2, rh - 4);
        if (val) {
          const a = Math.min(1, val);
          c2.fillStyle = `rgba(233,199,143,${0.25 + 0.75 * a})`; c2.fillRect(x + 3, y + 4 + (rh - 8) * (1 - a), cw - 6, (rh - 8) * a);
        }
      }
    });
    c2.fillStyle = '#dcd9d0'; c2.font = `13px ${MONO}`;
    c2.fillText(groove.on ? `bar ${groove.bar + 1}  ·  ${Math.round(P.gTempo)} bpm  ·  root ${noteName(groove.lowMidi(P.root))}` : 'groove off', 6, 16);
  };

  if (kind === 'meter') {
    const hist = new Float32Array(240);
    let idx = 0;
    view.draw = () => {
      clear();
      hist[idx] = meter.peak; idx = (idx + 1) % hist.length;
      const toY = (lin: number): number => h - clamp01((20 * Math.log10(Math.max(1e-4, lin)) + 48) / 48) * h;
      c2.lineWidth = 1;
      c2.strokeStyle = '#444'; c2.beginPath(); c2.moveTo(0, toY(1)); c2.lineTo(w, toY(1)); c2.stroke();
      c2.strokeStyle = '#333'; c2.beginPath(); c2.moveTo(0, toY(0.5)); c2.lineTo(w, toY(0.5)); c2.stroke();
      c2.strokeStyle = '#bdb8aa'; c2.lineWidth = 1.5; c2.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const x = (i / (hist.length - 1)) * w, y = toY(hist[(idx + i) % hist.length]);
        if (i) c2.lineTo(x, y); else c2.moveTo(x, y);
      }
      c2.stroke();
      c2.fillStyle = '#8f8c82'; c2.font = `12px ${MONO}`;
      c2.fillText('0 dBFS', 6, toY(1) + 14); c2.fillText('-6', 6, toY(0.5) + 14);
      const ctx = inst.audio.ctx;
      const lat = ctx ? `  ·  audio ${Math.round((ctx.outputLatency || ctx.baseLatency || 0) * 1000)} ms` : '';
      c2.textAlign = 'right';
      c2.fillText(`${inst.stats.fps} fps${lat}`, w - 6, 16);
      c2.textAlign = 'left';
      c2.fillStyle = '#dcd9d0'; c2.font = `13px ${MONO}`;
      c2.fillText(`peak ${db(meter.hold)} dBFS   rms ${db(meter.rms)}   clips ${meter.clips}`, 6, h - 8);
    };
  }
  return view;
}
