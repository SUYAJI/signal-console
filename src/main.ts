import './styles.css';
import { createInstrument, type Instrument } from './engine/instrument';
import { decodePatch } from './patch';
import { buildControls } from './ui/controls';
import { initStage } from './ui/stage';
import { initRecorder } from './ui/recorder';
import { initKeep } from './ui/keep';
import { unpackItem } from './library';
import { initPage } from './ui/page';

declare global {
  interface Window { __sc?: Instrument }
}

function boot(): void {
  const canvas = document.getElementById('out') as HTMLCanvasElement;
  const query = new URLSearchParams(location.search);
  if (query.has('embed')) document.documentElement.classList.add('embed');

  let inst: Instrument;
  try {
    inst = createInstrument(canvas);
  } catch (e) {
    const p = document.createElement('p');
    p.className = 'err';
    p.textContent = e instanceof Error ? e.message : 'The instrument could not start in this browser.';
    document.getElementById('stage')!.replaceChildren(p);
    return;
  }

  const onProgram = (i: number): void => {
    inst.applyPreset(i);
    history.replaceState(null, '', location.pathname + location.search + '#' + inst.presets[i].id);
  };
  // each part needs something the next one makes, so they are wired through these two late bindings
  let record = (): void => {};
  let armDraw = (): void => {};
  const controls = buildControls(inst, { onProgram, onDraw: () => armDraw() });
  const stage = initStage(inst, canvas, { onProgram, record: () => record() });
  armDraw = () => stage.armDraw();
  const say = (msg: string, ms?: number): void => stage.say(msg, ms);
  const keep = initKeep(inst, canvas, say);
  const recorder = initRecorder(inst, canvas, keep, say);
  record = () => recorder.toggle();
  initPage(inst, { onProgram: (i) => { controls.closePanel(); onProgram(i); } });

  // The address can name a program (#caustic), carry a sound (#caustic;ratio=2&fold=0.3),
  // or carry a saved sound or a take in packed form (#t=...).
  function openAddress(): void {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash.startsWith('t=')) {
      void unpackItem(hash.slice(2)).then((item) => { if (item) keep.openLinked(item); else say('That link could not be read.', 4000); });
      return;
    }
    const [id, patch] = hash.split(';');
    const index = inst.presets.findIndex((pr) => pr.id === id);
    if (patch) inst.loadState(id, decodePatch(patch));
    else if (index >= 0) inst.applyPreset(index);
  }
  inst.applyPreset(1);
  openAddress();
  window.addEventListener('hashchange', () => { keep.stop(); openAddress(); });

  if (query.has('debug')) window.__sc = inst;
  inst.start();
}

boot();
