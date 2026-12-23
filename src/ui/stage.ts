// The picture and everything you do directly on it: dragging the loop's center, drawing a waveform,
// the buttons along its top edge, keyboard shortcuts and note input.

import type { Instrument } from '../engine/instrument';
import { degToMidi, noteName, SCALES } from '../harmony';
import { clamp01 } from '../dsp';

const NOTE_KEYS = 'asdfghjk';

export function initStage(inst: Instrument, canvas: HTMLCanvasElement, hooks: { onProgram(i: number): void; record(): void }) {
  const stage = document.getElementById('stage')!;
  const banner = document.getElementById('banner')!;
  const dline = document.getElementById('drawline')!;
  const $ = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;

  let bannerTimer = 0;
  function say(msg: string, ms = 0): void {
    clearTimeout(bannerTimer);
    banner.textContent = msg;
    if (ms) bannerTimer = window.setTimeout(() => { banner.textContent = ''; }, ms);
  }

  // ---------- drag the loop's center, or draw a waveform ----------
  let drag: number | null = null, armDraw = false;
  let stroke: [number, number][] = [];
  const rel = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)];
  };
  const center = (u: number, v: number): void => { inst.set('cx', u); inst.set('cy', 1 - v); };
  function setArm(on: boolean): void {
    armDraw = on;
    stage.classList.toggle('arm', on);
    say(on ? 'Draw one closed stroke on the picture. It becomes the waveform.' : '');
  }
  canvas.addEventListener('pointerdown', (e) => {
    drag = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const [u, v] = rel(e);
    if (armDraw) { stroke = [[u, v]]; dline.setAttribute('points', u + ',' + v); } else center(u, v);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag) return;
    const [u, v] = rel(e);
    if (armDraw) { stroke.push([u, v]); dline.setAttribute('points', stroke.map((p) => p.join(',')).join(' ')); } else center(u, v);
  });
  const endDrag = (e: PointerEvent): void => {
    if (e.pointerId !== drag) return;
    drag = null;
    if (!armDraw) return;
    const ok = inst.drawShape(stroke);
    dline.setAttribute('points', '');
    setArm(false);
    if (!ok) say('That stroke was too short to use.', 2500);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('dblclick', () => { if (!armDraw) center(0.5, 0.5); });

  // ---------- sound ----------
  const startBtn = $('start');
  startBtn.addEventListener('click', () => inst.startAudio());
  inst.onAudioStart(() => startBtn.remove());
  // Mobile browsers suspend audio when the page is backgrounded or interrupted; the next touch brings it back.
  document.addEventListener('pointerdown', () => { const c = inst.audio.ctx; if (c && c.state !== 'running') void c.resume(); }, true);

  // ---------- buttons ----------
  const toggle = (btn: HTMLButtonElement, apply: (on: boolean) => void): (() => void) => {
    const flip = (): void => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      apply(on);
    };
    btn.addEventListener('click', flip);
    return flip;
  };
  // Hold can also change when a take is played back, so the button follows the instrument instead of keeping its own state.
  const holdBtn = $('hold');
  const toggleHold = (): void => inst.setHold(!inst.core.st.hold);
  holdBtn.addEventListener('click', toggleHold);
  inst.onAction((kind, v) => { if (kind === 'hold') holdBtn.setAttribute('aria-pressed', String(!!v)); });
  const toggleMute = toggle($('mute'), (on) => inst.setMuted(on));
  toggle($('reader'), (on) => inst.setShowReader(on));
  $('clear').addEventListener('click', () => inst.clear());

  // ---------- notes: the keyboard row and MIDI ----------
  const keysBtn = $('keys'), keysRow = document.getElementById('keysrow')!;
  let keysOn = false, octave = 0, midiAsked = false;
  const midiFor = (deg: number): number => degToMidi(inst.P.root, inst.P.scale, deg + octave * SCALES[inst.P.scale].steps.length);
  function playDegree(deg: number): void {
    inst.startAudio();
    inst.playNote(midiFor(deg));
  }
  // The same eight notes as buttons on the picture, so they can be tapped on a phone or clicked.
  const noteBtns = [...NOTE_KEYS].map((letter, deg) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nk';
    b.innerHTML = '<b></b><i></i>';
    b.lastElementChild!.textContent = letter.toUpperCase();
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); playDegree(deg); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 160); });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playDegree(deg); } });
    document.getElementById('notekeys')!.appendChild(b);
    return b;
  });
  const nameNotes = (): void => noteBtns.forEach((b, deg) => {
    const name = noteName(midiFor(deg)).replace('#', '♯');
    b.firstElementChild!.textContent = name;
    b.setAttribute('aria-label', 'Play ' + name);
  });
  const setOctave = (o: number): void => { octave = Math.max(-1, Math.min(2, o)); nameNotes(); };
  inst.onParam((key) => { if (key === 'root' || key === 'scale') nameNotes(); });
  function askMidi(): void {
    if (midiAsked || !navigator.requestMIDIAccess) return;
    midiAsked = true;
    navigator.requestMIDIAccess().then((access) => {
      const hook = (): void => access.inputs.forEach((port) => {
        port.onmidimessage = (ev) => {
          const d = ev.data;
          if (keysOn && d && (d[0] & 0xf0) === 0x90 && d[2] > 0) { inst.startAudio(); inst.playNote(d[1]); }
        };
      });
      hook();
      access.onstatechange = hook;
    }, () => { /* MIDI refused: the keyboard row still works */ });
  }
  const toggleKeys = toggle(keysBtn, (on) => { keysOn = on; keysRow.hidden = !on; if (on) { nameNotes(); askMidi(); } });
  $('octdown').addEventListener('click', () => setOctave(octave - 1));
  $('octup').addEventListener('click', () => setOctave(octave + 1));
  $('keysoff').addEventListener('click', () => toggleKeys());

  // ---------- shortcuts ----------
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(t.tagName)) return;
    const k = e.key.toLowerCase();
    if (keysOn) {
      if (k === 'escape') { toggleKeys(); return; }
      const deg = NOTE_KEYS.indexOf(k);
      if (deg !== -1 && k.length === 1) { if (!e.repeat) playDegree(deg); return; }
      if (k === 'z') { setOctave(octave - 1); return; }
      if (k === 'x') { setOctave(octave + 1); return; }
    }
    if (k === 'h') toggleHold();
    else if (k === 'c') inst.clear();
    else if (k === 'm') toggleMute();
    else if (k === 'r') hooks.record();
    else if (k === 'k') toggleKeys();
    else if (k === 'g') inst.set('gOn', inst.P.gOn ? 0 : 1);
    else if (k >= '1' && k <= '9' && inst.presets[+k - 1]) hooks.onProgram(+k - 1);
  });

  return { say, armDraw: () => setArm(!armDraw) };
}
