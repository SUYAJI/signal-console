// Record: press once to start, again to stop. A recording is two things at once:
// the video and sound as files, and a take, which is everything that was done while it ran.

import type { Instrument } from '../engine/instrument';
import { captureSound, clock, MAX_TAKE_MS, packShape, thin, type TakeEvent } from '../library';
import type { Keep, TakeFiles } from './keep';

// MP4 first: it opens everywhere. WebM where the browser cannot write MP4.
const VIDEO_TYPES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

const pick = (types: string[]): string | undefined => types.find((t) => MediaRecorder.isTypeSupported(t));
const ext = (mime: string): string => (mime.includes('mp4') ? 'mp4' : 'webm');
const stamp = (): string => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');

export function initRecorder(inst: Instrument, canvas: HTMLCanvasElement, keep: Keep, say: (msg: string, ms?: number) => void): { toggle(): void } {
  const btn = document.getElementById('rec') as HTMLButtonElement;
  const label = btn.querySelector('span')!;
  let stopNow: (() => void) | null = null;

  function start(): void {
    if (!window.MediaRecorder) { say('Recording is not supported in this browser.', 4000); return; }
    keep.stop();
    inst.startAudio();
    const graph = inst.audio.graph;
    if (!graph) { say('Recording needs sound, and sound could not start.', 4000); return; }

    // the take: where things stood, then what was done
    const preset = inst.presets[inst.activePreset]?.id ?? '';
    const begin = captureSound(inst.P, preset, inst.core.shape);
    const ev: TakeEvent[] = [];
    const t0 = performance.now();
    const at = (): number => Math.round(performance.now() - t0);
    if (inst.P.gOn) ev.push([0, 'gOn', 1]);
    if (inst.core.st.hold) ev.push([0, '!hold', 1]);
    const offs = [
      inst.onParam((key, value) => ev.push([at(), key, Number(value.toPrecision(6))])),
      inst.onAction((kind, value) => {
        if (kind === 'shape') ev.push([at(), '!shape', packShape(inst.core.shape.x, inst.core.shape.y)]);
        else ev.push([at(), '!' + kind, value]);
      }),
      // loading a program empties the picture
      inst.onPreset(() => ev.push([at(), '!clear'])),
    ];

    // the files
    const vType = pick(VIDEO_TYPES), aType = pick(AUDIO_TYPES);
    const picture = canvas.captureStream(60);
    const both = new MediaStream([...picture.getVideoTracks(), ...graph.recDest.stream.getAudioTracks()]);
    const rv = new MediaRecorder(both, { ...(vType ? { mimeType: vType } : {}), videoBitsPerSecond: 16e6, audioBitsPerSecond: 256e3 });
    const ra = new MediaRecorder(graph.recDest.stream, { ...(aType ? { mimeType: aType } : {}), audioBitsPerSecond: 256e3 });
    const cv: Blob[] = [], ca: Blob[] = [];
    rv.ondataavailable = (e) => { if (e.data.size) cv.push(e.data); };
    ra.ondataavailable = (e) => { if (e.data.size) ca.push(e.data); };

    let left = 2, failed = false;
    const done = (): void => {
      if (--left) return;
      picture.getTracks().forEach((t) => t.stop());
      const dur = Math.min(MAX_TAKE_MS, at());
      const vm = rv.mimeType || vType || 'video/webm', am = ra.mimeType || aType || 'audio/webm';
      const video = new Blob(cv, { type: vm }), audio = new Blob(ca, { type: am });
      const name = 'signal-console-' + stamp();
      const files: TakeFiles | null = failed || !video.size ? null
        : { video, audio, videoName: `${name}.${ext(vm)}`, audioName: `${name}-sound.${ext(am)}`, label: `${ext(vm).toUpperCase()} ${(video.size / 1e6).toFixed(1)} MB` };
      if (!files) say('The video could not be written, but the take was kept and plays back.', 5000);
      void keep.addTake({ ...begin, dur, ev: thin(ev) }, files);
    };
    rv.onstop = done;
    ra.onstop = done;
    rv.onerror = ra.onerror = () => { failed = true; };
    rv.start(1000);
    ra.start(1000);

    btn.classList.add('on');
    btn.setAttribute('aria-pressed', 'true');
    const tick = setInterval(() => {
      label.textContent = 'Stop ' + clock(at());
      if (at() >= MAX_TAKE_MS) stopNow?.();
    }, 250);
    label.textContent = 'Stop 0:00';
    stopNow = () => {
      stopNow = null;
      clearInterval(tick);
      offs.forEach((off) => off());
      btn.classList.remove('on');
      btn.setAttribute('aria-pressed', 'false');
      label.textContent = 'Record';
      if (rv.state !== 'inactive') rv.stop(); else done();
      if (ra.state !== 'inactive') ra.stop(); else done();
    };
  }

  const toggle = (): void => { if (stopNow) stopNow(); else start(); };
  btn.addEventListener('click', toggle);
  return { toggle };
}
