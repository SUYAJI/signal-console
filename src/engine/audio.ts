// The sound: one Web Audio graph. Every node runs on the browser's audio thread; this file only sets it up
// and steers it once per frame from what the reader measured. The synthesis code is 0.4's, moved here with types.

import { NPTS, ROWS, type ChordVoice, type Core } from './core';
import { SHAPE_N } from '../shape';
import { SCALES, midiToFreq, noteName, degToMidi as degToMidiIn, chordTones as chordTonesIn } from '../harmony';
import { clamp01, foldCurve, softClipCurve } from '../dsp';

type SrcNode = OscillatorNode | AudioBufferSourceNode;
export interface AudioGraph {
  bus: GainNode; toneF: BiquadFilterNode; master: GainNode; meterAn: AnalyserNode; recDest: MediaStreamAudioDestinationNode;
  shapeXn: WaveShaperNode; shapeYn: WaveShaperNode; sizeX: GainNode; sizeY: GainNode; anX: AnalyserNode; anY: AnalyserNode;
  beamOut: GainNode; fb: GainNode; wet: GainNode; oscX: OscillatorNode; oscY: OscillatorNode;
  scoreOut: GainNode; bank: { o: OscillatorNode; a: GainNode }[];
  lastFold: number; lastScale: number; lastRoot: number; srcX: SrcNode | null; srcY: SrcNode | null; src: number;
}

export type Audio = ReturnType<typeof createAudio>;

export function createAudio(core: Core, hooks: { onStart(ctx: AudioContext, au: AudioGraph): void }) {
  const { P, S, st, column, meas, chord, meter } = core;
  let ctx!: AudioContext;
  let au!: AudioGraph;
  let started = false;
  const outBuf = new Float32Array(2048);
  const degToMidi = (deg: number): number => degToMidiIn(P.root, P.scale, deg);
  const chordTones = (rootDeg: number): number[] => chordTonesIn(P.root, P.scale, rootDeg);

  function start(): void {
    if (started) { if (ctx.state !== 'running') void ctx.resume(); return; }
    // iOS Safari: play through the silent switch like any other instrument app.
    try { const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* not supported */ }
    const AC: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    if (ctx.state !== 'running') void ctx.resume();
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const t0 = ctx.currentTime + 0.05;

    // Output chain: bus -> tone (lowpass) -> DC block -> compressor -> soft clip -> master -> speakers + recorder + meter
    const bus = g(1);
    const toneF = ctx.createBiquadFilter(); toneF.type = 'lowpass'; toneF.frequency.value = P.tone; toneF.Q.value = 0.5;
    const dc = ctx.createBiquadFilter(); dc.type = 'highpass'; dc.frequency.value = 24;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    const clip = ctx.createWaveShaper(); clip.curve = softClipCurve(); clip.oversample = '2x';
    const master = g(P.master);
    const meterAn = ctx.createAnalyser(); meterAn.fftSize = 2048;
    const recDest = ctx.createMediaStreamDestination();
    bus.connect(toneF); toneF.connect(dc); dc.connect(comp); comp.connect(clip); clip.connect(master);
    master.connect(ctx.destination); master.connect(recDest); clip.connect(meterAn);

    // BEAM voice: x -> left, y -> right. The analysers read exactly what is being played, and the picture is drawn from them.
    const shapeXn = ctx.createWaveShaper(), shapeYn = ctx.createWaveShaper();
    shapeXn.oversample = shapeYn.oversample = '2x';
    shapeXn.curve = shapeYn.curve = foldCurve(0);
    const sizeX = g(P.size), sizeY = g(P.size);
    shapeXn.connect(sizeX); shapeYn.connect(sizeY);
    const anX = ctx.createAnalyser(), anY = ctx.createAnalyser();
    anX.fftSize = anY.fftSize = NPTS;
    sizeX.connect(anX); sizeY.connect(anY);
    const merger = ctx.createChannelMerger(2);
    const xL = g(1), xR = g(0.3), yR = g(1), yL = g(0.3);
    sizeX.connect(xL); sizeX.connect(xR); sizeY.connect(yR); sizeY.connect(yL);
    xL.connect(merger, 0, 0); yL.connect(merger, 0, 0); yR.connect(merger, 0, 1); xR.connect(merger, 0, 1);
    const beamOut = g(P.vBeam * 0.5);
    merger.connect(beamOut);
    // Echo whose decay follows the loop's Persist: the trails you see last as long as the echoes you hear.
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.09;
    const fb = g(0), wet = g(0);
    merger.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(beamOut);
    beamOut.connect(bus);
    const oscX = ctx.createOscillator(), oscY = ctx.createOscillator();
    oscX.frequency.value = P.pitch * P.ratio + P.drift; oscY.frequency.value = P.pitch;
    oscX.start(t0); oscY.start(t0);

    // CHORD voice: three pitched voices placed by the reader's measurements, pulled toward chord tones by Consonance.
    const chordOut = g(P.vChord * 0.35);
    const chordF = ctx.createBiquadFilter(); chordF.type = 'lowpass'; chordF.frequency.value = 1200; chordF.Q.value = 0.7;
    chordF.connect(chordOut); chordOut.connect(bus);
    chord.voices = [0, 1, 2].map((i) => {
      const o = ctx.createOscillator(); o.type = i === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = midiToFreq(P.root + 12);
      const a = g(0); o.connect(a); a.connect(chordF); o.start(t0);
      return { o, a, midi: P.root + 12, lastSet: 0 };
    });
    chord.f = chordF; chord.out = chordOut;

    // SCORE voice: one sine per band of the column under the playhead, tuned to the harmony's scale.
    const scoreOut = g(P.vScore * 0.16);
    scoreOut.connect(bus);
    const bank = [];
    for (let i = 0; i < ROWS; i++) {
      const o = ctx.createOscillator(); o.frequency.value = midiToFreq(degToMidi(i - 8));
      const a = g(0); o.connect(a); a.connect(scoreOut); o.start(t0);
      bank.push({ o, a });
    }
    au = { bus, toneF, master, meterAn, recDest, shapeXn, shapeYn, sizeX, sizeY, anX, anY, beamOut, fb, wet, oscX, oscY,
           scoreOut, bank, lastFold: 0, lastScale: -1, lastRoot: -1, srcX: null, srcY: null, src: -1 };
    started = true;
    setSource(P.source);
    hooks.onStart(ctx, au);
  }
  function makeShapeSources(): [AudioBufferSourceNode, AudioBufferSourceNode] {
    const mk = (arr: Float32Array<ArrayBuffer>): AudioBufferSourceNode => { const b = ctx.createBuffer(1, SHAPE_N, ctx.sampleRate); b.copyToChannel(arr, 0); const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s; };
    const sx = mk(core.shape.x), sy = mk(core.shape.y);
    const t0 = ctx.currentTime + 0.03; sx.start(t0); sy.start(t0);
    return [sx, sy];
  }
  function setSource(mode: number): void {
    if (!started) return;
    if (au.srcX && au.srcY) { try { au.srcX.disconnect(); au.srcY.disconnect(); } catch { /* already disconnected */ } }
    if (au.src === 1 && au.srcX && au.srcY) { try { au.srcX.stop(); au.srcY.stop(); } catch { /* already stopped */ } }
    if (mode === 0) { au.srcX = au.oscX; au.srcY = au.oscY; } else { [au.srcX, au.srcY] = makeShapeSources(); }
    au.srcX!.connect(au.shapeXn); au.srcY!.connect(au.shapeYn);
    au.src = mode;
  }

  // Chord placement. Root voice: vertical centroid of the image picks a scale degree (two octaves across the height).
  // Voices 2 and 3: free intervals from the image's horizontal spread and centroid, pulled toward the root's chord tones
  // by Consonance (strict = chord tones, mid = scale tones, low = semitones, free = unquantized), choosing the candidate nearest the previous pitch so lines move smoothly.
  function updateChord(now: number): void {
    const st = SCALES[P.scale].steps, n = st.length;
    const rawDeg = (meas.cy - 0.5) * 2 * n;
    if (chord.rootDeg === null || Math.abs(rawDeg - chord.rootDeg) > 0.65) chord.rootDeg = Math.round(rawDeg);
    const rootDeg: number = chord.rootDeg;
    const rootMidi = degToMidi(rootDeg) + 12;
    const tones = chordTones(rootDeg).map((m) => m + 12);
    const free2 = rootMidi + 12 * clamp01(meas.sx * 4.5);                 // 1 to 2 octaves range above root
    const free3 = rootMidi + 12 * Math.log2(1 + 2 * clamp01(meas.cx));    // 1 to 3 ratio (an octave and a fifth)
    // Consonance is a ladder of allowed pitch sets, so the upper voices are always in tune until the very bottom:
    //   > 0.66 chord tones  |  > 0.33 any scale tone  |  > 0.08 any semitone  |  below that, blend toward the free interval.
    const cons = S.cons;
    const pool = cons > 0.66 ? tones
      : cons > 0.33 ? Array.from({ length: 3 * n }, (_, i) => degToMidi(rootDeg + i - n) + 12)
      : Array.from({ length: 37 }, (_, i) => rootMidi - 12 + i);
    const pull = cons > 0.08 ? 1 : cons / 0.08;
    const place = (freeM: number, v: ChordVoice): number => {
      let best = pool[0], bestCost = 1e9;
      for (const q of pool) { const cost = Math.abs(q - freeM) + 0.35 * Math.abs(q - v.midi); if (cost < bestCost) { bestCost = cost; best = q; } }
      return freeM + pull * (best - freeM);
    };
    const targets = [rootMidi, place(free2, chord.voices[1]), place(free3, chord.voices[2])];
    const glide = Math.max(0.005, S.glide);
    chord.voices.forEach((v, i) => {
      const m = targets[i];
      if (Math.abs(m - v.midi) > 0.02) { v.midi = m; v.o.frequency.setTargetAtTime(midiToFreq(m), now, glide); }
      chord.midis[i] = m; chord.names[i] = noteName(m) + (Math.abs(m - Math.round(m)) > 0.1 ? (m > Math.round(m) ? '+' : '-') : '');
    });
    // Level follows brightness (fast up, slow down); tone opens with spread.
    const lvl = clamp01((meas.level - 0.015) * 6);
    const g = Math.sqrt(lvl) * 0.5;
    chord.voices.forEach((v, i) => { const gi = g * (i === 0 ? 1 : 0.7); const cur = v.a.gain.value; v.a.gain.setTargetAtTime(gi, now, gi > cur ? 0.03 : 0.25); });
    chord.f!.frequency.setTargetAtTime(400 * Math.pow(2, 4 * clamp01((meas.sx + meas.sy) * 2.2)), now, 0.08);
  }

  function update(): void {
    if (!started) return;
    const now = ctx.currentTime, T = 0.02;
    const fy = S.pitch, fx = S.pitch * S.ratio + S.drift;
    if (au.src === 0) { au.oscX.frequency.setTargetAtTime(fx, now, T); au.oscY.frequency.setTargetAtTime(fy, now, T); }
    else { const base = ctx.sampleRate / SHAPE_N; (au.srcX as AudioBufferSourceNode).playbackRate.setTargetAtTime(fx / base, now, T); (au.srcY as AudioBufferSourceNode).playbackRate.setTargetAtTime(fy / base, now, T); }
    au.sizeX.gain.setTargetAtTime(S.size, now, T); au.sizeY.gain.setTargetAtTime(S.size, now, T);
    if (Math.abs(S.fold - au.lastFold) > 0.004) { au.shapeXn.curve = au.shapeYn.curve = foldCurve(S.fold); au.lastFold = S.fold; }
    au.beamOut.gain.setTargetAtTime(S.vBeam * 0.5, now, T);
    const e = P.echo ? Math.min(0.9, Math.pow(S.persist, 60 * 0.09)) : 0;
    au.fb.gain.setTargetAtTime(e, now, 0.05); au.wet.gain.setTargetAtTime(e * 0.6, now, 0.05);
    chord.out!.gain.setTargetAtTime(S.vChord * 0.35, now, T);
    au.scoreOut.gain.setTargetAtTime(S.vScore * 0.16, now, T);
    if (au.lastScale !== P.scale || au.lastRoot !== P.root) {
      au.bank.forEach((b, i) => b.o.frequency.setTargetAtTime(midiToFreq(degToMidi(i - 8)), now, 0.03));
      au.lastScale = P.scale; au.lastRoot = P.root; chord.rootDeg = null;
    }
    for (let i = 0; i < ROWS; i++) { const a = clamp01((column[i] - 0.04) * 2.2); au.bank[i].a.gain.setTargetAtTime(a * a * 0.9, now, 0.012); }
    updateChord(now);
    au.toneF.frequency.setTargetAtTime(S.tone, now, 0.05);
    au.master.gain.setTargetAtTime(st.muted ? 0 : S.master, now, T);
    // meter on the final output
    au.meterAn.getFloatTimeDomainData(outBuf);
    let pk = 0, sq = 0;
    for (let i = 0; i < outBuf.length; i++) { const v = Math.abs(outBuf[i]); if (v > pk) pk = v; sq += v * v; }
    meter.peak = pk; meter.rms = Math.sqrt(sq / outBuf.length);
    meter.hold = Math.max(pk, meter.hold * 0.985);
    if (pk >= 0.999) meter.clips++;
  }

  return {
    start, setSource, update,
    get started() { return started; },
    get ctx(): AudioContext | null { return started ? ctx : null; },
    get graph(): AudioGraph | null { return started ? au : null; },
  };
}
