// Record: press once to start, again to stop. A recording is two things at once:
// the video and sound as files, and a take, which is everything that was done while it ran.

import type { Instrument } from '../engine/instrument';
import { captureSound, clock, MAX_TAKE_MS, packShape, thin, type TakeEvent } from '../library';
import type { Keep, TakeFiles } from './keep';

// MP4 first: it opens everywhere. WebM where the browser cannot write MP4.
const VIDEO_TYPES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4;codecs=opus', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

/**
 * A recorder that works its way down a list of formats. A browser can say it supports a format and then fail
 * when the encoder starts (some builds list AAC without having it), so each one is tried for real:
 * if a recorder errors or stops by itself, the next format takes over.
 */
const worked = new Map<string[], number>();   // the format that worked last time, so it is not searched for again

function fileRecorder(stream: MediaStream, types: string[], options: MediaRecorderOptions): { stop(): Promise<Blob | null> } {
  const candidates = types.filter((t) => MediaRecorder.isTypeSupported(t));
  let rec: MediaRecorder | null = null, chunks: Blob[] = [], index = worked.get(types) ?? 0, stopping = false;
  let finish: (b: Blob | null) => void = () => {};
  const result = new Promise<Blob | null>((resolve) => { finish = resolve; });

  function begin(): void {
    const mime = candidates[index];
    chunks = [];
    try {
      rec = new MediaRecorder(stream, { ...options, ...(mime ? { mimeType: mime } : {}) });
    } catch {
      next();
      return;
    }
    const mine = rec, mineChunks = chunks;
    mine.ondataavailable = (e) => { if (e.data.size) mineChunks.push(e.data); };
    mine.onstop = () => {
      if (mine !== rec) return;
      const blob = new Blob(mineChunks, { type: mine.mimeType || mime || '' });
      if (stopping && blob.size) { worked.set(types, index); finish(blob); }
      else if (stopping) finish(null);
      else next();   // it stopped without being asked: this format does not work here
    };
    mine.start(1000);
  }
  function next(): void {
    index++;
    if (index < Math.max(1, candidates.length)) begin(); else { rec = null; if (stopping) finish(null); }
  }
  begin();
  return {
    stop(): Promise<Blob | null> {
      stopping = true;
      if (rec && rec.state !== 'inactive') rec.stop(); else finish(null);
      return result;
    },
  };
}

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
    const picture = canvas.captureStream(60);
    const both = new MediaStream([...picture.getVideoTracks(), ...graph.recDest.stream.getAudioTracks()]);
    const video = fileRecorder(both, VIDEO_TYPES, { videoBitsPerSecond: 16e6, audioBitsPerSecond: 256e3 });
    const audio = fileRecorder(graph.recDest.stream, AUDIO_TYPES, { audioBitsPerSecond: 256e3 });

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
      const dur = Math.min(MAX_TAKE_MS, at());
      void Promise.all([video.stop(), audio.stop()]).then(([v, a]) => {
        picture.getTracks().forEach((t) => t.stop());
        const name = 'signal-console-' + stamp();
        const files: TakeFiles | null = v && a
          ? { video: v, audio: a, videoName: `${name}.${ext(v.type)}`, audioName: `${name}-sound.${ext(a.type)}`, label: `${ext(v.type).toUpperCase()} ${(v.size / 1e6).toFixed(1)} MB` }
          : null;
        if (!files) say('The video could not be written in this browser, but the take was kept and plays back.', 6000);
        return keep.addTake({ ...begin, dur, ev: thin(ev) }, files);
      });
    };
  }

  const toggle = (): void => { if (stopNow) stopNow(); else start(); };
  btn.addEventListener('click', toggle);
  return { toggle };
}
