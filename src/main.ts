import './styles.css';
import { createInstrument, type Instrument } from './engine/instrument';
import { DEFAULTS, type Params } from './params';
import { decodePatch } from './patch';
import { buildControls } from './ui/controls';
import { initStage } from './ui/stage';
import { initRecorder } from './ui/recorder';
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
  armDraw = stage.armDraw;
  record = initRecorder(inst, canvas, (msg) => stage.say(msg, 4000)).toggle;
  initPage(inst, { onProgram: (i) => { controls.closePanel(); onProgram(i); } });

  // The address can name a program (#caustic) and carry a patch (#caustic;ratio=2&fold=0.3).
  const [id, patch] = decodeURIComponent(location.hash.slice(1)).split(';');
  const fromHash = inst.presets.findIndex((pr) => pr.id === id);
  inst.applyPreset(fromHash >= 0 ? fromHash : 1);
  if (patch) {
    const base: Partial<Params> = { ...DEFAULTS };
    delete base.gOn;
    inst.applyPatch({ ...base, ...decodePatch(patch) });
  }

  if (query.has('debug')) window.__sc = inst;
  inst.start();
}

boot();
