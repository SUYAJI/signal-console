// Keeping things: the Save sound button, the list of what you have saved, playing a take back, and links.

import type { Instrument } from '../engine/instrument';
import { decodePatch } from '../patch';
import {
  captureSound, clock, loadLibrary, newId, packItem, saveLibrary, unpackShape,
  type SavedItem, type TakeEvent,
} from '../library';
import type { ParamKey } from '../params';

/** The recorded files of a take. They are too large to store, so they last until the page is closed. */
export interface TakeFiles { video: Blob; audio: Blob; videoName: string; audioName: string; label: string }

export interface Keep {
  addTake(take: Pick<SavedItem, 'preset' | 'patch' | 'shape' | 'dur' | 'ev'>, files: TakeFiles | null): Promise<void>;
  openLinked(item: SavedItem): void;
  readonly playing: boolean;
  stop(): void;
}

function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export function initKeep(inst: Instrument, canvas: HTMLCanvasElement, say: (msg: string, ms?: number) => void): Keep {
  const list = document.getElementById('mine')!;
  const empty = document.getElementById('mine-empty')!;
  const card = document.getElementById('tcard')!;
  const cardInfo = document.getElementById('tinfo')!;
  const startBtn = document.getElementById('start');
  const $ = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;

  let items = loadLibrary(localStorage);
  const files = new Map<string, TakeFiles>();
  let cardId: string | null = null;

  const presetName = (id: string): string => inst.presets.find((p) => p.id === id)?.name ?? 'Signal Console';
  const persist = (): void => { if (!saveLibrary(localStorage, items)) say('This browser would not store it. Its storage may be full or switched off.', 6000); };

  // ---------- a small picture of what is on screen ----------
  function snapshot(): Promise<string> {
    return new Promise((resolve) => {
      const off = inst.onTick(() => {
        off();
        try {
          const c = document.createElement('canvas');
          c.width = 160; c.height = 90;
          const g = c.getContext('2d')!;
          const sw = canvas.width, sh = canvas.height, want = sw / sh > 16 / 9 ? [sh * 16 / 9, sh] : [sw, sw * 9 / 16];
          g.drawImage(canvas, (sw - want[0]) / 2, (sh - want[1]) / 2, want[0], want[1], 0, 0, 160, 90);
          resolve(c.toDataURL('image/jpeg', 0.72));
        } catch {
          resolve('');
        }
      });
    });
  }

  // ---------- playing a take back ----------
  let play: { item: SavedItem; off: () => void } | null = null;
  let loading = false;
  function stop(finished = false): void {
    if (!play) return;
    play.off();
    play = null;
    say(finished ? 'The take has ended. Everything is still live.' : '', finished ? 3000 : 0);
    render();
  }
  function apply(e: TakeEvent): void {
    const [, k, v] = e;
    if (k === '!clear') inst.clear();
    else if (k === '!hold') inst.setHold(!!v);
    else if (k === '!shape') { const s = Array.isArray(v) ? unpackShape(v) : null; if (s) inst.setShape(s.x, s.y); }
    else if (typeof v === 'number') inst.set(k as ParamKey, v);
  }
  function load(item: SavedItem): void {
    loading = true;
    inst.set('gOn', 0);
    inst.setHold(false);
    inst.loadState(item.preset, decodePatch(item.patch), item.shape ? unpackShape(item.shape) ?? undefined : undefined);
    loading = false;
  }
  function start(item: SavedItem): void {
    stop();
    inst.startAudio();
    load(item);
    const ev = item.ev ?? [], dur = item.dur ?? 0, t0 = performance.now();
    let i = 0;
    const off = inst.onTick(() => {
      const t = performance.now() - t0;
      while (i < ev.length && ev[i][0] <= t) apply(ev[i++]);
      if (t >= dur) stop(true);
    });
    play = { item, off };
    say(`Playing ${item.name || 'the take'}, ${clock(dur)}. Turn anything while it plays.`);
    render();
  }
  // loading a program by hand ends a take that is playing
  inst.onPreset(() => { if (play && !loading) stop(); });

  // ---------- links ----------
  async function copyLink(item: SavedItem): Promise<void> {
    const base = location.origin + location.pathname + location.search;
    const url = item.kind === 'sound' && !item.shape ? `${base}#${item.preset};${item.patch}` : `${base}#t=${await packItem(item)}`;
    const what = item.kind === 'take' ? 'It opens the instrument and plays this take.' : 'It opens the instrument with this sound.';
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied. ' + what, 3500);
    } catch {
      history.replaceState(null, '', url);
      say('The link is in the address bar. ' + what, 4500);
    }
  }

  // ---------- the list ----------
  const text = (tag: string, cls: string, s: string): HTMLElement => { const e = document.createElement(tag); e.className = cls; e.textContent = s; return e; };
  function button(label: string, title: string, fn: (b: HTMLButtonElement) => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tbtn';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', () => fn(b));
    return b;
  }
  function render(): void {
    empty.hidden = items.length > 0;
    list.hidden = items.length === 0;
    list.replaceChildren(...items.map((item) => {
      const li = document.createElement('li');
      const pic = document.createElement('img');
      pic.alt = '';
      pic.width = 64; pic.height = 36;
      if (item.thumb) pic.src = item.thumb;
      const name = document.createElement('input');
      name.className = 'mname';
      name.value = item.name;
      name.maxLength = 60;
      name.setAttribute('aria-label', 'Name');
      name.addEventListener('change', () => { item.name = name.value.trim() || item.name; name.value = item.name; persist(); });
      const meta = item.kind === 'take' ? `Take · ${clock(item.dur ?? 0)} · ${presetName(item.preset)}` : `Sound · ${presetName(item.preset)}`;
      const mid = document.createElement('div');
      mid.className = 'mt';
      mid.append(name, text('span', 'k', meta));
      const acts = document.createElement('div');
      acts.className = 'mact';
      const isPlaying = play?.item.id === item.id;
      if (item.kind === 'take') acts.append(button(isPlaying ? 'Stop' : 'Play', isPlaying ? 'Stop playing this take' : 'Play this take back in the instrument', () => { if (isPlaying) stop(); else { start(item); window.scrollTo({ top: 0, behavior: 'smooth' }); } }));
      else acts.append(button('Load', 'Load this sound', () => { stop(); load(item); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
      acts.append(button('Copy link', 'Copy a link that opens this', () => void copyLink(item)));
      const f = files.get(item.id);
      if (f) acts.append(button('Video', 'Download the recorded video', () => download(f.video, f.videoName)), button('Audio', 'Download the recorded sound alone', () => download(f.audio, f.audioName)));
      acts.append(button('Delete', 'Delete this from your list', (b) => {
        if (b.dataset.sure) { if (play?.item.id === item.id) stop(); items = items.filter((x) => x.id !== item.id); files.delete(item.id); if (cardId === item.id) card.hidden = true; persist(); render(); return; }
        b.dataset.sure = '1';
        b.textContent = 'Really delete?';
        setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete'; }, 3000);
      }));
      li.append(pic, mid, acts);
      return li;
    }));
  }

  function nextName(kind: SavedItem['kind'], preset: string): string {
    const stem = kind === 'take' ? 'Take' : presetName(preset);
    let n = 1;
    const taken = new Set(items.map((x) => x.name));
    while (taken.has(`${stem} ${n}`)) n++;
    return `${stem} ${n}`;
  }

  // ---------- Save sound ----------
  $('save').addEventListener('click', () => void (async () => {
    const id = inst.presets[inst.activePreset]?.id ?? '';
    const item: SavedItem = { id: newId(), kind: 'sound', name: nextName('sound', id), at: Date.now(), ...captureSound(inst.P, id, inst.core.shape), thumb: await snapshot() };
    items = [item, ...items];
    persist();
    render();
    say(`Saved as ${item.name}. It is in the list under the instrument.`, 3500);
  })());

  // ---------- the card that appears on the picture after a recording ----------
  $('tplay').addEventListener('click', () => { const it = items.find((x) => x.id === cardId); if (it) start(it); });
  $('tvid').addEventListener('click', () => { const f = cardId && files.get(cardId); if (f) download(f.video, f.videoName); });
  $('taud').addEventListener('click', () => { const f = cardId && files.get(cardId); if (f) download(f.audio, f.audioName); });
  $('tclose').addEventListener('click', () => { card.hidden = true; });

  render();

  return {
    async addTake(take, f) {
      const item: SavedItem = { id: newId(), kind: 'take', name: nextName('take', take.preset), at: Date.now(), ...take, thumb: await snapshot() };
      items = [item, ...items];
      if (f) files.set(item.id, f);
      persist();
      render();
      cardId = item.id;
      cardInfo.textContent = `${item.name} · ${clock(item.dur ?? 0)}${f ? ' · ' + f.label : ''}. It is in the list under the instrument.`;
      $('tvid').hidden = $('taud').hidden = !f;
      card.hidden = false;
    },
    openLinked(item) {
      if (item.kind === 'sound') { load(item); say('This sound came with the link. Save sound keeps it.', 4500); return; }
      load(item);
      if (inst.audio.started) { start(item); return; }
      // sound needs a click before it can start, so the take waits for the Start button
      if (startBtn) {
        startBtn.textContent = `Play the take · ${clock(item.dur ?? 0)}`;
        startBtn.addEventListener('click', () => start(item), { once: true });
      }
    },
    get playing() { return play !== null; },
    stop: () => stop(),
  };
}
