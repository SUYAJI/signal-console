// The instrument: one object that owns the picture, the sound and the parameters.
// The interface talks only to this file. Nothing in here touches the page outside the canvas it is given.
//
// One signal path:  BEAM (x, y at audio rate) -> ENGINE (figure / waves / raster / flow) -> LOOP (feedback image) -> READER
//                   BEAM is heard directly (x left, y right).
//                   READER drives CHORD (3 pitched voices held to the harmony) and SCORE (24 bands).
// Visual time runs on a fixed 60 Hz step so the loop behaves the same at any frame rate.

import { createCore, NPTS } from './core';
import { createRenderer, type View } from './renderer';
import { createAudio } from './audio';
import { createGroove } from './groove';
import { PARAM_KEYS, NO_SLEW, type ParamKey, type Params } from '../params';
import { PRESETS } from '../presets';
import { fold, hsv } from '../dsp';
import { sampleShape, strokeToShape } from '../shape';
import { midiToFreq } from '../harmony';

const STEP = 1 / 60;
const TAU = 6.2831853;

type ParamListener = (key: ParamKey, value: number) => void;

/** A modulation route: (source value - offset) * depth is added to a parameter before smoothing. */
export interface Route {
  src: 'reader' | 'audio' | 'groove';
  field: string;
  key: ParamKey;
  depth: number;
  offset?: number;
}

export type Instrument = ReturnType<typeof createInstrument>;

export function createInstrument(canvas: HTMLCanvasElement) {
  const core = createCore();
  const { P, S, st, bufX, bufY, meas, chord } = core;
  const renderer = createRenderer(canvas, core);
  const groove = createGroove(core);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const paramListeners = new Set<ParamListener>();
  const tickListeners = new Set<() => void>();
  const audioListeners = new Set<() => void>();
  const presetListeners = new Set<(index: number) => void>();

  const audio = createAudio(core, {
    onStart(ctx, graph) {
      groove.attach(ctx, graph.bus);
      audioListeners.forEach((f) => f());
    },
  });

  // ---------- parameters ----------
  /** Set one parameter. Every control, program, patch link and note goes through here. */
  function set(key: ParamKey, value: number): void {
    if (P[key] === value) return;
    P[key] = value;
    if (key === 'engine' && value === 3) st.partInit = true;
    else if (key === 'source') audio.setSource(value);
    else if (key === 'gOn') {
      if (value) { audio.start(); groove.start(); } else groove.stop();
    }
    paramListeners.forEach((f) => f(key, value));
  }

  let activePreset = -1;
  /** Load a program: its values, a centered loop and an empty picture. */
  function applyPreset(i: number): void {
    const pr = PRESETS[i];
    if (!pr) return;
    for (const k of Object.keys(pr.p) as ParamKey[]) {
      let v = pr.p[k] as number;
      if (reducedMotion && (k === 'rotate' || k === 'shift' || k === 'drift')) v *= 0.4;
      set(k, v);
    }
    if (pr.p.engine === 3) st.partInit = true;
    audio.setSource(P.source);
    set('cx', 0.5);
    set('cy', 0.5);
    chord.rootDeg = null;
    renderer.clearLoop();
    activePreset = i;
    presetListeners.forEach((f) => f(i));
  }

  /** Apply values from a patch link on top of whatever is loaded. */
  function applyPatch(p: Partial<Params>): void {
    for (const k of Object.keys(p) as ParamKey[]) set(k, p[k] as number);
    if (p.engine === 3) st.partInit = true;
    chord.rootDeg = null;
    renderer.clearLoop();
  }

  // ---------- modulation bus: the extension point for audio-reactive control ----------
  // Sources publish normalized measurements. A route behaves exactly like a hand on the knob.
  // The loop reader is the first source; an audio input is the second. Nothing in the interface uses these yet.
  const inputMeas = { level: 0, slow: 0, transient: 0, centroid: 0, bands: new Float32Array(8) };
  const mod = {
    sources: {
      reader: (): Record<string, number> => ({ level: meas.level, cx: meas.cx, cy: meas.cy, width: meas.sx, height: meas.sy }),
      audio: (): Record<string, unknown> => inputMeas,
      groove: (): Record<string, number> => ({ kick: groove.kickEnv() }),
    },
    routes: [] as Route[],
    sum: {} as Partial<Record<ParamKey, number>>,
    collect(): Partial<Record<ParamKey, number>> {
      const o = this.sum;
      for (const k in o) o[k as ParamKey] = 0;
      for (const r of this.routes) {
        const v = this.sources[r.src]()[r.field];
        if (typeof v === 'number') o[r.key] = (o[r.key] || 0) + (v - (r.offset || 0)) * r.depth;
      }
      return o;
    },
  };

  // Audio input: attach an <audio>/<video> element, a MediaStream or an AudioNode. It is analyzed (level, transient,
  // centroid, 8 bands) and, by default, heard through the output chain.
  const input = {
    node: null as AudioNode | null,
    analyser: null as AnalyserNode | null,
    monitor: null as GainNode | null,
    buf: new Float32Array(2048),
    freq: new Float32Array(1024),
    resumeGroove: false,
    attach(source: HTMLMediaElement | MediaStream | AudioNode, listen = true): void {
      audio.start();
      this.detach();
      const ctx = audio.ctx!;
      if (P.gOn) { this.resumeGroove = true; set('gOn', 0); }
      if (source instanceof HTMLMediaElement) this.node = ctx.createMediaElementSource(source);
      else if (source instanceof MediaStream) this.node = ctx.createMediaStreamSource(source);
      else this.node = source;
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.6;
      this.monitor = ctx.createGain();
      this.monitor.gain.value = listen ? 1 : 0;
      this.node.connect(this.analyser);
      this.node.connect(this.monitor);
      this.monitor.connect(audio.graph!.bus);
    },
    detach(): void {
      const was = this.node;
      if (this.node && this.monitor) { try { this.node.disconnect(); this.monitor.disconnect(); } catch { /* already disconnected */ } }
      this.node = this.analyser = this.monitor = null;
      if (was && this.resumeGroove) { this.resumeGroove = false; set('gOn', 1); }
    },
    analyze(): void {
      const an = this.analyser;
      const ctx = audio.ctx;
      if (!an || !ctx) return;
      an.getFloatTimeDomainData(this.buf);
      an.getFloatFrequencyData(this.freq);
      let sq = 0;
      for (let i = 0; i < this.buf.length; i++) sq += this.buf[i] * this.buf[i];
      const rms = Math.sqrt(sq / this.buf.length);
      const m = inputMeas;
      m.level += (rms - m.level) * 0.5;
      m.slow += (rms - m.slow) * 0.03;
      m.transient = Math.max(0, m.level - m.slow * 1.2);
      let num = 0, den = 0;
      const nb = this.freq.length;
      for (let i = 1; i < nb; i++) { const a = Math.pow(10, this.freq[i] / 20); num += a * i; den += a; }
      m.centroid = den > 0 ? num / den / nb : 0;
      for (let b = 0; b < 8; b++) {
        const lo = Math.floor(Math.pow(2, b) * 2), hi = Math.min(nb, Math.floor(Math.pow(2, b + 1) * 2));
        let acc = 0;
        for (let i = lo; i < hi; i++) acc += Math.pow(10, this.freq[i] / 20);
        m.bands[b] = acc / Math.max(1, hi - lo);
      }
    },
  };

  // ---------- the frame ----------
  const views: View[] = [];
  const beamColor = [1, 1, 1];
  const stats = { fps: 0 };
  let acc = 0, last = performance.now(), fc = 0, fpsT = last, renderMs = 0, slowFrames = 0, paused = false;

  /** Move every smoothed value toward its control, and advance the clocks that depend on them. */
  function slew(): void {
    const k = 1 - Math.exp(-STEP / 0.09);
    const ms = mod.routes.length ? mod.collect() : null;
    for (const key of PARAM_KEYS) {
      const target = P[key] + (ms?.[key] ?? 0);
      S[key] = NO_SLEW.has(key) ? P[key] : S[key] + (target - S[key]) * k;
    }
    st.phase += S.drift * STEP * TAU;
    const gp = groove.on && S.sweep > 0.001 ? groove.playPos(S.sweep) : null;
    st.playX = gp !== null ? gp : (st.playX + S.sweep * STEP) % 1;
    const bc = hsv(((S.hue % 1) + 1) % 1, 0.72, 1);
    beamColor[0] = bc[0]; beamColor[1] = bc[1]; beamColor[2] = bc[2];
  }

  function render(now: number): void {
    const tR = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += dt;
    let steps = 0;

    // 1. the beam: the audio that is playing right now, or the same math while sound is off
    const graph = audio.graph;
    if (graph) {
      graph.anX.getFloatTimeDomainData(bufX);
      graph.anY.getFloatTimeDomainData(bufY);
    } else {
      const { x: shapeX, y: shapeY } = core.shape;
      for (let i = 0; i < NPTS; i++) {
        const s = (i / NPTS) * 8;
        if (P.source === 0) {
          const t = s * TAU;
          bufX[i] = fold(Math.sin(S.ratio * t + st.phase), S.fold) * S.size;
          bufY[i] = fold(Math.sin(t), S.fold) * S.size;
        } else {
          bufX[i] = fold(sampleShape(shapeX, S.ratio * s + st.phase / TAU), S.fold) * S.size;
          bufY[i] = fold(sampleShape(shapeY, s), S.fold) * S.size;
        }
      }
    }
    renderer.drawField(dt);

    // 2. the loop advances in fixed 60 Hz steps, at most 4 per frame
    while (acc >= STEP && steps < 4) { slew(); renderer.stepLoop(beamColor); acc -= STEP; steps++; }
    if (acc > STEP * 4) acc = 0;

    // 3. read the loop, then steer the sound from what was read
    renderer.readLoop();
    audio.update();
    const ctx = audio.ctx;
    if (ctx) { groove.update(ctx.currentTime); input.analyze(); }

    // 4. panel views, then the picture
    renderer.present(views);
    tickListeners.forEach((f) => f());

    fc++;
    renderMs += performance.now() - tR;
    if (now - fpsT > 500) {
      const fps = Math.round((fc * 1000) / (now - fpsT));
      // Lower-performance devices: after three slow half-seconds, drop the render scale and thin the heavier engines.
      // Only frames that are both slow and expensive count; a hidden or throttled tab has slow but cheap frames.
      const avgMs = renderMs / Math.max(1, fc);
      renderMs = 0;
      slowFrames = fps < 40 && avgMs > 12 ? slowFrames + 1 : 0;
      if (slowFrames >= 3 && !st.lowPerf) { st.lowPerf = true; st.PR = 1; renderer.rebuild(); }
      stats.fps = fps;
      fc = 0;
      fpsT = now;
    }
  }

  function frame(now: number): void {
    // ask for the next frame first, so one bad frame cannot stop the picture
    requestAnimationFrame(frame);
    if (!paused) render(now);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); acc = 0; } });

  return {
    core, P: P as Readonly<Params>, S: S as Readonly<Params>, presets: PRESETS, renderer, audio, groove, mod, input, views, stats,
    set, applyPreset, applyPatch,
    get activePreset(): number { return activePreset; },
    /** Start drawing. Sound starts separately, from a click. */
    start(): void { requestAnimationFrame(frame); },
    startAudio(): void { audio.start(); },
    clear(): void { renderer.clearLoop(); },
    setHold(v: boolean): void { st.hold = v; },
    setMuted(v: boolean): void { st.muted = v; },
    setShowReader(v: boolean): void { st.showReader = v; },
    /** Use a stroke drawn on the picture as the waveform. Returns false if it was too short. */
    drawShape(stroke: ReadonlyArray<readonly [number, number]>): boolean {
      const s = strokeToShape(stroke, renderer.width / renderer.height);
      if (!s) return false;
      core.shape.x = s.x;
      core.shape.y = s.y;
      set('ratio', 1);
      set('drift', 0);
      if (P.source === 1) audio.setSource(1); else set('source', 1);
      return true;
    },
    /** Play a note: the beam's pitch moves to it. */
    playNote(midi: number): void { set('pitch', Math.max(40, Math.min(880, midiToFreq(midi)))); },
    onParam(f: ParamListener): () => void { paramListeners.add(f); return () => paramListeners.delete(f); },
    onTick(f: () => void): void { tickListeners.add(f); },
    onAudioStart(f: () => void): void { audioListeners.add(f); },
    onPreset(f: (index: number) => void): void { presetListeners.add(f); },
    /** For tests and captures: advance exactly n frames with the clock stopped, then run() to resume. */
    step(n: number): void { paused = true; let t = last; for (let i = 0; i < n; i++) { t += 1000 / 60; render(t); } },
    run(): void { paused = false; last = performance.now(); acc = 0; },
  };
}
