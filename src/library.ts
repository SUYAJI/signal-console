// What you keep: saved sounds and takes.
// A sound is a program plus every value that differs from the defaults, and the drawn waveform if there is one.
// A take is a sound plus everything that was done to it while recording, with times, so it can be played back.
// Both are small enough to live in the browser's storage and to travel inside a link.

import { DEFAULTS, type ParamKey, type Params } from './params';
import { cleanValue, decodePatch, encodePatch } from './patch';
import { SHAPE_N } from './shape';

/** [milliseconds from the start, what, value]. `what` is a parameter name, or `!clear`, `!hold`, `!shape`. */
export type TakeEvent = [number, string, (number | number[])?];

export interface SavedItem {
  id: string;
  kind: 'sound' | 'take';
  name: string;
  /** When it was saved, in milliseconds since 1970. */
  at: number;
  preset: string;
  patch: string;
  /** The drawn waveform: x then y, each value times 1000. Present only when the sound uses one. */
  shape?: number[];
  /** A small picture of it, as a data address. */
  thumb?: string;
  /** Takes only: length in milliseconds and the events. */
  dur?: number;
  ev?: TakeEvent[];
}

export const MAX_TAKE_MS = 180_000;
const MAX_EVENTS = 40_000;
const STORE_KEY = 'signal-console:library:1';

export function packShape(x: ArrayLike<number>, y: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < SHAPE_N; i++) out.push(Math.round(x[i] * 1000));
  for (let i = 0; i < SHAPE_N; i++) out.push(Math.round(y[i] * 1000));
  return out;
}

export function unpackShape(s: readonly number[]): { x: Float32Array; y: Float32Array } | null {
  if (s.length !== SHAPE_N * 2) return null;
  const x = new Float32Array(SHAPE_N), y = new Float32Array(SHAPE_N);
  for (let i = 0; i < SHAPE_N; i++) { x[i] = clampUnit(s[i] / 1000); y[i] = clampUnit(s[SHAPE_N + i] / 1000); }
  return { x, y };
}
const clampUnit = (v: number): number => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** Everything needed to bring a sound back. */
export function captureSound(P: Params, presetId: string, shape: { x: ArrayLike<number>; y: ArrayLike<number> }): Pick<SavedItem, 'preset' | 'patch' | 'shape'> {
  return { preset: presetId, patch: encodePatch(P), ...(P.source === 1 ? { shape: packShape(shape.x, shape.y) } : {}) };
}

/**
 * A knob drag produces an event for every pointer move. Keep one every `gap` milliseconds for each control,
 * and always the last of a run, so the control ends exactly where it was left.
 */
export function thin(events: readonly TakeEvent[], gap = 33): TakeEvent[] {
  const lastIndex = new Map<string, number>();
  events.forEach((e, i) => lastIndex.set(e[1], i));
  const nextOfKey = events.map(() => -1);
  const seen = new Map<string, number>();
  for (let i = events.length - 1; i >= 0; i--) {
    const k = events[i][1];
    nextOfKey[i] = seen.get(k) ?? -1;
    seen.set(k, i);
  }
  const keptAt = new Map<string, number>();
  const out: TakeEvent[] = [];
  events.forEach((e, i) => {
    const [t, k] = e;
    const prev = keptAt.get(k);
    const next = nextOfKey[i];
    const endsRun = next === -1 || events[next][0] - t > gap;
    if (k.startsWith('!') || prev === undefined || t - prev >= gap || endsRun) {
      out.push(e);
      keptAt.set(k, t);
    }
  });
  return out;
}

/** Checks something that claims to be a saved item, from storage or from a link. Returns null if it is not usable. */
export function sanitize(raw: unknown): SavedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind === 'take' ? 'take' : r.kind === 'sound' ? 'sound' : null;
  if (!kind || typeof r.patch !== 'string' || r.patch.length > 4000) return null;
  const item: SavedItem = {
    id: typeof r.id === 'string' && r.id.length < 40 ? r.id : newId(),
    kind,
    name: typeof r.name === 'string' ? r.name.slice(0, 60) : '',
    at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0,
    preset: typeof r.preset === 'string' ? r.preset.slice(0, 40) : '',
    patch: encodePatch({ ...DEFAULTS, ...decodePatch(r.patch) }),
  };
  if (Array.isArray(r.shape) && unpackShape(r.shape as number[])) item.shape = (r.shape as number[]).map((v) => Math.round(clampUnit(Number(v) / 1000) * 1000));
  if (typeof r.thumb === 'string' && r.thumb.startsWith('data:image/jpeg;base64,') && r.thumb.length < 40_000) item.thumb = r.thumb;
  if (kind === 'take') {
    if (!Array.isArray(r.ev) || typeof r.dur !== 'number' || !Number.isFinite(r.dur)) return null;
    item.dur = Math.max(0, Math.min(MAX_TAKE_MS, r.dur));
    const ev: TakeEvent[] = [];
    for (const e of (r.ev as unknown[]).slice(0, MAX_EVENTS)) {
      if (!Array.isArray(e) || typeof e[0] !== 'number' || typeof e[1] !== 'string') continue;
      const t = Math.max(0, Math.min(item.dur, e[0]));
      const k = e[1];
      if (k === '!clear') ev.push([t, k]);
      else if (k === '!hold') ev.push([t, k, e[2] ? 1 : 0]);
      else if (k === '!shape') { if (Array.isArray(e[2]) && unpackShape(e[2] as number[])) ev.push([t, k, e[2] as number[]]); }
      else if (k in DEFAULTS && typeof e[2] === 'number') {
        const v = cleanValue(k as ParamKey, e[2]);
        if (v !== null) ev.push([t, k, v]);
      }
    }
    item.ev = ev.sort((a, b) => a[0] - b[0]);
  }
  return item;
}

export const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const clock = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

// ---------- storage ----------
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadLibrary(store: Store): SavedItem[] {
  try {
    const raw = JSON.parse(store.getItem(STORE_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.map(sanitize).filter((x): x is SavedItem => x !== null) : [];
  } catch {
    return [];
  }
}

/** Returns false when the browser refused, which happens when its storage is full or switched off. */
export function saveLibrary(store: Store, items: readonly SavedItem[]): boolean {
  try {
    store.setItem(STORE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

// ---------- links ----------
// A link carries one item, compressed where the browser can, as text that is safe in an address.
const toB64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** `z` + compressed, or `j` + plain where the browser cannot compress. The thumbnail and id stay behind. */
export async function packItem(item: SavedItem): Promise<string> {
  const { id: _id, thumb: _thumb, at: _at, ...rest } = item;
  const bytes = new TextEncoder().encode(JSON.stringify(rest));
  if (typeof CompressionStream === 'undefined') return 'j' + toB64(bytes);
  return 'z' + toB64(await pipe(bytes, new CompressionStream('deflate-raw')));
}

export async function unpackItem(s: string): Promise<SavedItem | null> {
  try {
    const body = fromB64(s.slice(1));
    const bytes = s[0] === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : s[0] === 'j' ? body : null;
    if (!bytes || bytes.length > 4_000_000) return null;
    return sanitize(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
