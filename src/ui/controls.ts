// The performance strip and the module panels.
// The strip holds the six program pads and, for each module, the few controls you reach for while playing.
// A module's name opens its panel: every control it has, a live view, and a line on what the view shows.

import type { Instrument } from '../engine/instrument';
import { CONTROLS, MODULES, type ModuleSpec, type ParamKey } from '../params';
import { createKnob } from './knob';
import { createSegmented } from './segmented';
import { createView } from './views';

/** The full one-line role of each module, shown in its panel. */
const ROLES: Record<string, string> = {
  program: 'Which engine turns the signal into light. All of them feed the same loop.',
  beam: 'Two signals draw the figure. X plays left, Y plays right.',
  loop: 'The last frame, moved and fed back. Its trails are the echoes you hear.',
  harmony: 'Where the image sits and how wide it is choose the notes.',
  voices: 'Three ways the same image is heard.',
  groove: 'A quiet half-time dub pulse under the voices. Kick and sub follow the harmony.',
  out: 'Level, tone and the echo.',
};

function control(inst: Instrument, m: ModuleSpec, key: ParamKey): HTMLElement {
  const spec = CONTROLS[key];
  if (!spec) throw new Error('No control is registered for ' + key);
  const label = m.name + ' ' + spec.label.replace('.', '');
  return spec.kind === 'knob' ? createKnob(inst, spec, label) : createSegmented(inst, spec, label);
}

export function buildControls(inst: Instrument, hooks: { onProgram(i: number): void; onDraw(): void }): { closePanel(): void } {
  const pads = document.getElementById('pads')!;
  const groups = document.getElementById('groups')!;
  const panels = document.getElementById('panels')!;

  inst.presets.forEach((pr, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pad';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<b>${i + 1}</b><span>${pr.name}</span>`;
    b.addEventListener('click', () => hooks.onProgram(i));
    pads.appendChild(b);
  });
  inst.onPreset((i) => [...pads.children].forEach((b, j) => b.setAttribute('aria-pressed', String(j === i))));

  let open: { panel: HTMLElement; trigger: HTMLButtonElement } | null = null;
  function closePanel(returnFocus = false): void {
    if (!open) return;
    open.panel.hidden = true;
    open.trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) open.trigger.focus();
    open = null;
  }

  for (const m of MODULES) {
    // strip
    const grp = document.createElement('div');
    grp.className = 'grp';
    grp.style.flexGrow = String(Math.max(1.35, m.strip.length));
    grp.style.minWidth = Math.max(104, m.strip.length * 76) + 'px';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'gname';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'panel-' + m.id);
    trigger.title = 'All ' + m.name + ' controls';
    trigger.innerHTML = `<span>${m.name}</span><i aria-hidden="true"></i>`;
    const gk = document.createElement('div');
    gk.className = 'gknobs';
    m.strip.forEach((k) => gk.appendChild(control(inst, m, k)));
    grp.append(trigger, gk);
    groups.appendChild(grp);

    // panel
    const panel = document.createElement('section');
    panel.className = 'mpanel';
    panel.id = 'panel-' + m.id;
    panel.hidden = true;
    panel.setAttribute('aria-label', m.name + ', all controls');
    panel.innerHTML = `<header><div><h3>${m.name}</h3><p>${ROLES[m.id] ?? m.role}</p></div><button type="button" class="cap close">Close</button></header>
      <div class="pbody"><figure><canvas class="view" aria-hidden="true"></canvas><figcaption>${m.note}</figcaption></figure><div class="pknobs"></div></div>`;
    const pk = panel.querySelector('.pknobs')!;
    m.all.forEach((k) => pk.appendChild(control(inst, m, k)));
    if (m.draw) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cap drawbtn';
      b.textContent = 'Draw a shape';
      b.title = 'Draw one closed stroke on the picture. It becomes the waveform.';
      b.addEventListener('click', () => { closePanel(); hooks.onDraw(); });
      const wrap = document.createElement('div');
      wrap.className = 'segwrap';
      wrap.appendChild(b);
      pk.appendChild(wrap);
    }
    panels.appendChild(panel);
    inst.views.push(createView(inst, m.view, panel.querySelector('canvas')!, () => !panel.hidden));

    const closeBtn = panel.querySelector<HTMLButtonElement>('.close')!;
    closeBtn.addEventListener('click', () => closePanel(true));
    trigger.addEventListener('click', () => {
      const wasOpen = open?.panel === panel;
      closePanel();
      if (wasOpen) return;
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      open = { panel, trigger };
      closeBtn.focus({ preventScroll: true });
    });
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) closePanel(true); });
  return { closePanel: () => closePanel() };
}
