// The page around the instrument: the program's title and description, the list of programs, and the chord readout.

import type { Instrument } from '../engine/instrument';
import { ENGINE_LABELS, type ParamKey } from '../params';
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
    bind('about', pr ? pr.about : '');
    [...list.querySelectorAll('button')].forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  }
  inst.onPreset(programChanged);

  // the line under the title follows the controls it names
  function paintParam(key: ParamKey): void {
    const P = inst.P;
    if (key === 'engine') bind('engine', ENGINE_LABELS[P.engine]);
    if (key === 'root' || key === 'scale') bind('key', pretty(keyLabel(P.root, P.scale)));
    if (key === 'gTempo') bind('bpm', String(Math.round(P.gTempo)));
  }
  inst.onParam(paintParam);
  (['engine', 'root', 'gTempo'] as ParamKey[]).forEach(paintParam);

  // the chord the picture is choosing, a few times a second
  const chordBig = document.getElementById('chord')!, keyName = document.getElementById('keyname')!;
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
  });
}
