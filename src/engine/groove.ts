// Groove: the dub accompaniment. Synthesized per hit and scheduled on the audio clock with a short lookahead.
// Moved from 0.4 with types added.

import type { Core } from './core';
import { midiToFreq } from '../harmony';

interface GrooveNodes {
  out: GainNode; dry: GainNode; nb: AudioBuffer; dIn: GainNode; delay: DelayNode; fb: GainNode; dOut: GainNode;
  vIn: GainNode; vOut: GainNode; wob: OscillatorNode; texF: BiquadFilterNode; texG: GainNode; tex: AudioBufferSourceNode | null;
}
interface Mark { t: number; bar: number }
/** One sixteenth of the bar: which sounds play and how hard. */
export interface Step { k?: number; sub?: number; r?: number; h?: number; s?: number; o?: number; thr?: number; c?: number }

export type Groove = ReturnType<typeof createGroove>;

export function createGroove(core: Core) {
  const { P, S, chord } = core;
  let ctx!: AudioContext;
  let bus!: AudioNode;

  // ---------- groove : ambient dub accompaniment ----------
  // A sparse half-time pattern, synthesized per hit and scheduled on the audio clock with a short lookahead, never on frames.
  // It feeds the same bus as the voices, so Tone, the limiter, Level and the recorder all include it.
  // Kick and sub are tuned to the harmony : the kick sits on the Root, the sub follows the chord root the image is choosing.
  const groove = {
    on: false, nodes: null as GrooveNodes | null, timer: 0 as number | ReturnType<typeof setInterval>, next: 0, step: 0, bar: 0, marks: [] as Mark[], kicks: [] as number[], seed: 7, pattern: null as Step[] | null, throwUntil: 0, resumeAfter: false,
    rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; },
    lowMidi(m: number): number { let x = ((Math.round(m) % 12) + 12) % 12 + 24; if (x < 28) x += 12; return x; },   // E1 .. D#2, 41-78 Hz
    build(): void {
      const g = (v = 1): GainNode => { const n = ctx.createGain(); n.gain.value = v; return n; };
      const out = g(0); out.connect(bus);
      const dry = g(1); dry.connect(out);
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // dub delay : dotted eighth, each repeat darker and thinner, a slow tape wobble on the time
      const dIn = g(0.5), delay = ctx.createDelay(2), fb = g(0.45), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), dOut = g(0.8);
      hp.type = 'highpass'; hp.frequency.value = 380; lp.type = 'lowpass'; lp.frequency.value = 2300;
      delay.delayTime.value = 0.75 * 60 / P.gTempo;
      dIn.connect(delay); delay.connect(hp); hp.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(dOut); dOut.connect(out);
      const wob = ctx.createOscillator(), wobG = g(0.0018); wob.frequency.value = 0.31; wob.connect(wobG); wobG.connect(delay.delayTime); wob.start();
      // space : a generated decaying-noise room, fed by the percussion and the delay
      const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) { const t = i / len; ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.4) * Math.min(1, t * 250); } }
      const verb = ctx.createConvolver(); verb.buffer = ir; const vIn = g(1), vOut = g(0.3); vIn.connect(verb); verb.connect(vOut); vOut.connect(out); dOut.connect(vIn);
      // texture : a faint band-limited hiss under everything
      const texF = ctx.createBiquadFilter(); texF.type = 'bandpass'; texF.frequency.value = 2600; texF.Q.value = 0.6;
      const texG = g(0.006); texF.connect(texG); texG.connect(out);
      this.nodes = { out, dry, nb, dIn, delay, fb, dOut, vIn, vOut, wob, texF, texG, tex: null };
    },
    // per-hit routing : dry, dub send, space send
    route(node: AudioNode, dub: number, space: number): void {
      const n = this.nodes!; node.connect(n.dry);
      if (dub > 0) { const s = ctx.createGain(); s.gain.value = dub; node.connect(s); s.connect(n.dIn); }
      if (space > 0) { const s = ctx.createGain(); s.gain.value = space; node.connect(s); s.connect(n.vIn); }
    },
    noise(t: number, dur: number): AudioBufferSourceNode { const s = ctx.createBufferSource(); s.buffer = this.nodes!.nb; s.start(t, Math.random() * 0.7); s.stop(t + dur); return s; },
    kick(t: number, v: number): void {
      const f = midiToFreq(this.lowMidi(P.root));
      const o = ctx.createOscillator(), a = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 180;
      o.frequency.setValueAtTime(f * 2.4, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.36 * v, t + 0.008); a.gain.setTargetAtTime(0, t + 0.04, 0.17);
      o.connect(lp); lp.connect(a); this.route(a, 0, 0); o.start(t); o.stop(t + 1.3);
      this.kicks.push(t); if (this.kicks.length > 8) this.kicks.shift();
    },
    sub(t: number, v: number): void {
      const f = midiToFreq(this.lowMidi(chord.midis[0] || P.root));
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.frequency.value = f;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.2 * v, t + 0.14); a.gain.setTargetAtTime(0, t + 0.5, 0.55);
      o.connect(a); this.route(a, 0, 0); o.start(t); o.stop(t + 3.5);
    },
    rim(t: number, v: number, dub: number): void {
      const s = this.noise(t, 0.25), bp = ctx.createBiquadFilter(), a = ctx.createGain();
      bp.type = 'bandpass'; bp.frequency.value = 1750; bp.Q.value = 1.3;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.3 * v, t + 0.002); a.gain.setTargetAtTime(0, t + 0.004, 0.032);
      const o = ctx.createOscillator(), oa = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 390;
      oa.gain.setValueAtTime(0.16 * v, t); oa.gain.setTargetAtTime(0, t, 0.018);
      const mix = ctx.createGain(); s.connect(bp); bp.connect(a); a.connect(mix); o.connect(oa); oa.connect(mix);
      this.route(mix, dub, 0.35); o.start(t); o.stop(t + 0.2);
    },
    hat(t: number, v: number, open: boolean): void {
      const s = this.noise(t, open ? 0.4 : 0.1), hp = ctx.createBiquadFilter(), a = ctx.createGain(), pan = ctx.createStereoPanner();
      hp.type = 'highpass'; hp.frequency.value = 7200; pan.pan.value = (this.rnd() - 0.5) * 0.5;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.07 * v, t + 0.001); a.gain.setTargetAtTime(0, t + 0.002, open ? 0.09 : 0.016);
      s.connect(hp); hp.connect(a); a.connect(pan); this.route(pan, open ? 0.25 : 0.06, 0.18);
    },
    shaker(t: number, v: number): void {
      const s = this.noise(t, 0.15), bp = ctx.createBiquadFilter(), a = ctx.createGain();
      bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 1.8;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.045 * v, t + 0.012); a.gain.setTargetAtTime(0, t + 0.02, 0.025);
      s.connect(bp); bp.connect(a); this.route(a, 0.04, 0.25);
    },
    crackle(t: number): void {
      const s = this.noise(t, 0.004), hp = ctx.createBiquadFilter(), a = ctx.createGain();
      hp.type = 'highpass'; hp.frequency.value = 2500; a.gain.value = 0.012 + 0.03 * this.rnd();
      s.connect(hp); hp.connect(a); a.connect(this.nodes!.dry);
    },
    // one bar of sixteenths : kick on one, rim on the half bar (a one-drop feel at half time), everything else sparse and probabilistic
    plan(): void {
      const v = S.gVary, r = (): number => this.rnd(), p: Step[] = Array.from({ length: 16 }, (): Step => ({})), phrase = this.bar % 8;
      p[0].k = 1;
      if (r() < 0.25 + 0.35 * v) p[10].k = 0.5;
      if (v > 0.55 && r() < v - 0.45) p[7].k = 0.28;
      if (this.bar % 2 === 0) p[0].sub = 1;
      p[8].r = 0.85;
      if (r() < 0.22 * v) p[14].r = 0.2;
      for (const i of [2, 6, 10, 14]) p[i].h = 0.5 + 0.25 * r();
      for (let i = 1; i < 16; i += 2) { if (r() < 0.1 + 0.45 * v) p[i].h = 0.12 + 0.18 * r(); if (r() < 0.12 + 0.35 * v) p[i].s = 0.4 + 0.5 * r(); }
      if (phrase === 7) p[14].o = 1;                      // an open hat to close the eight-bar phrase
      if (phrase === 3 || phrase === 7) p[8].thr = 1;     // a delay throw on the rim every four bars
      if (phrase === 0 && this.bar > 0 && r() < 0.5) p[2].h = p[6].h = 0;   // the hats breathe out at the top of a phrase
      for (let i = 0; i < 16; i++) if (r() < 0.04 + 0.12 * v) p[i].c = 1;
      this.pattern = p;
    },
    play(i: number, t0: number): void {
      const sd = 60 / P.gTempo / 4;
      if (i === 0) { this.plan(); this.marks.push({ t: t0, bar: this.bar }); if (this.marks.length > 8) this.marks.shift(); }
      const t = t0 + (i % 2 ? (S.gSwing - 0.5) * 2 * sd : 0), e = this.pattern![i];
      if (e.k) this.kick(t0, e.k);
      if (e.sub) this.sub(t0, e.sub);
      if (e.r) {
        this.rim(t, e.r, e.thr ? 0.9 : 0.3 * S.gDub + 0.1);
        if (e.thr) { const n = this.nodes!; this.throwUntil = t + sd * 10; n.fb.gain.setTargetAtTime(0.7, t, 0.02); n.fb.gain.setTargetAtTime(0.3 + 0.35 * S.gDub, t + sd * 6, 0.4); }
      }
      if (e.h) this.hat(t, e.h, false);
      if (e.o) this.hat(t, 0.6, true);
      if (e.s) this.shaker(t, e.s);
      if (e.c) this.crackle(t + sd * this.rnd());
    },
    tick(): void {
      if (!this.on || !ctx) return;
      const ahead = document.hidden ? 1.2 : 0.15;
      if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.02;   // recover after a stall without a burst of late hits
      while (this.next < ctx.currentTime + ahead) {
        this.play(this.step, this.next);
        this.next += 60 / P.gTempo / 4; this.step = (this.step + 1) % 16; if (this.step === 0) this.bar++;
      }
    },
    start(): void {
      if (this.on) return;
      if (!this.nodes) this.build();
      const n = this.nodes!;
      if (!n.tex) { n.tex = ctx.createBufferSource(); n.tex.buffer = n.nb; n.tex.loop = true; n.tex.connect(n.texF); n.tex.start(); }
      this.on = true; this.step = 0; this.bar = 0; this.marks.length = 0; this.next = ctx.currentTime + 0.08;
      n.out.gain.setTargetAtTime(S.gLevel * 0.8, ctx.currentTime, 0.05);
      this.tick(); this.timer = setInterval(() => this.tick(), 25);
    },
    stop(): void {
      if (!this.on) return;
      this.on = false; clearInterval(this.timer as ReturnType<typeof setInterval>); this.timer = 0;
      const n = this.nodes!; n.out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => { if (!this.on && n.tex) { try { n.tex.stop(); n.tex.disconnect(); } catch { /* already stopped */ } n.tex = null; } }, 2500);
    },
    update(now: number): void {
      if (!this.nodes) return;
      const n = this.nodes!;
      n.out.gain.setTargetAtTime(this.on ? S.gLevel * 0.8 : 0, now, 0.08);
      n.delay.delayTime.setTargetAtTime(0.75 * 60 / P.gTempo, now, 0.2);
      if (now > this.throwUntil) n.fb.gain.setTargetAtTime(0.3 + 0.35 * S.gDub, now, 0.2);
      n.dOut.gain.setTargetAtTime(0.4 + 0.6 * S.gDub, now, 0.1);
      n.vOut.gain.setTargetAtTime(0.6 * S.gSpace, now, 0.1);
      n.texG.gain.setTargetAtTime(0.003 + 0.008 * S.gVary, now, 0.3);
    },
    mark(now: number): Mark | null { let m: Mark | null = null; for (const x of this.marks) if (x.t <= now) m = x; return m; },
    // the score playhead locks to whole bars while the groove runs : Sweep picks 1, 2, 4 or 8 bars per pass
    playPos(sweep: number): number | null {
      const now = ctx.currentTime, m = this.mark(now); if (!m) return null;
      const barDur = 240 / P.gTempo, bars = Math.max(1, Math.min(8, Math.pow(2, Math.round(Math.log2(1 / (sweep * barDur))))));
      return (((m.bar % bars) + (now - m.t) / barDur) / bars) % 1;
    },
    curStep(): number { if (!ctx) return -1; const now = ctx.currentTime, m = this.mark(now); return m ? Math.floor((now - m.t) / (15 / P.gTempo)) % 16 : -1; },
    kickEnv(): number { if (!ctx) return 0; const now = ctx.currentTime; let k = -10; for (const t of this.kicks) if (t <= now) k = t; return Math.exp(-(now - k) / 0.15); },
  };

  return Object.assign(groove, {
    /** Called once the audio graph exists. */
    attach(c: AudioContext, b: AudioNode): void { ctx = c; bus = b; },
  });
}
