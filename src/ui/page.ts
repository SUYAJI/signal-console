// The page around the instrument: the program title, the list of programs, and the notes whose values follow the controls.

import type { Instrument } from '../engine/instrument';
import { CONTROLS, ENGINE_LABELS, type ParamKey } from '../params';
import { keyLabel } from '../harmony';

const pretty = (name: string): string => name.replace('#', '♯');

export function initPage(inst: Instrument, hooks: { onProgram(i: number): void }): void {
  const bind = (name: string, text: string): void => document.querySelectorAll(`[data-bind="${name}"]`).forEach((e) => { e.textContent = text; });

  // programs list
  const list = document.getElementById('plist')!;
  inst.presets.forEach((pr, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    const eng = ENGINE_LABELS[pr.p.engine ?? 0], key = keyLabel(pr.p.root ?? 48, pr.p.scale ?? 0);
    b.innerHTML = `<span class="n">${String(i + 1).padStart(2, '0')}</span><img src="./programs/${pr.id}.jpg" alt="" width="64" height="36" loading="lazy"><span class="t">${pr.name}</span><span class="k">${eng} · ${pretty(key)}</span>`;
    b.addEventListener('click', () => { hooks.onProgram(i); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    li.appendChild(b);
    list.appendChild(li);
  });

  function programChanged(i: number): void {
    const pr = inst.presets[i];
    bind('num', String(i + 1).padStart(2, '0'));
    bind('name', pr ? pr.name : 'Signal Console');
    [...list.querySelectorAll('button')].forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  }
  inst.onPreset(programChanged);

  // values that follow the controls
  const vals = [...document.querySelectorAll<HTMLElement>('[data-val]')].map((el) => [el, el.dataset.val as ParamKey] as const);
  function paintParam(key: ParamKey): void {
    const P = inst.P;
    if (key === 'engine') bind('engine', ENGINE_LABELS[P.engine]);
    if (key === 'root' || key === 'scale') bind('key', pretty(keyLabel(P.root, P.scale)));
    if (key === 'gTempo') bind('bpm', String(Math.round(P.gTempo)));
    for (const [el, k] of vals) if (k === key) { const c = CONTROLS[k]; el.textContent = c?.kind === 'knob' ? c.fmt(P[k]) : String(P[k]); }
  }
  const keyName = document.getElementById('keyname')!;
  inst.onParam(paintParam);
  (['engine', 'root', 'gTempo', ...vals.map(([, k]) => k)] as ParamKey[]).forEach(paintParam);

  // the chord the picture is choosing, a few times a second
  const chordBig = document.getElementById('chord')!, chordNote = document.getElementById('chord2')!;
  let n = 0, shown = '';
  inst.onTick(() => {
    if (n++ % 8) return;
    const names = inst.core.chord.names;
    const key = pretty(keyLabel(inst.P.root, inst.P.scale));
    // the chord voices only exist once sound has started; until then show the key the picture will be choosing from
    const text = names[0] ? names.map(pretty).join(' · ') : '';
    if (text + key === shown) return;
    shown = text + key;
    chordBig.textContent = text || key;
    keyName.textContent = text ? key + ', chosen by the picture' : 'the picture chooses the notes';
    chordNote.textContent = text || 'starts with the sound';
  });
}
