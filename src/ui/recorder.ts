// Record 8 seconds of picture and sound, then offer the take for download.

import type { Instrument } from '../engine/instrument';

const SECONDS = 8;

function pickType(cands: string[]): string | null {
  if (!window.MediaRecorder) return null;
  for (const t of cands) if (MediaRecorder.isTypeSupported(t)) return t;
  return '';
}

export function initRecorder(inst: Instrument, canvas: HTMLCanvasElement, say: (msg: string) => void): { toggle(): void } {
  const btn = document.getElementById('rec') as HTMLButtonElement;
  const label = btn.querySelector('span')!;
  const panel = document.getElementById('take')!;
  const vid = document.getElementById('takevid') as HTMLVideoElement;
  const info = document.getElementById('takeinfo')!;
  const note = document.getElementById('dlnote')!;
  let take: { bv: Blob; ba: Blob; url: string; vName: string; aName: string } | null = null;

  function offer(blob: Blob, name: string): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    note.textContent = 'Saved to your downloads folder.';
  }
  document.getElementById('dlav')!.addEventListener('click', () => take && offer(take.bv, take.vName));
  document.getElementById('dla')!.addEventListener('click', () => take && offer(take.ba, take.aName));

  function record(): void {
    if (btn.disabled) return;
    inst.startAudio();
    const graph = inst.audio.graph;
    const vType = pickType(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']);
    if (vType === null || !graph) { say('Recording is not supported in this browser.'); return; }
    const aType = pickType(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) || '';
    const vs = canvas.captureStream(60);
    const both = new MediaStream([...vs.getVideoTracks(), ...graph.recDest.stream.getAudioTracks()]);
    const r1 = new MediaRecorder(both, vType ? { mimeType: vType, videoBitsPerSecond: 12e6 } : undefined);
    const r2 = new MediaRecorder(graph.recDest.stream, aType ? { mimeType: aType } : undefined);
    const c1: Blob[] = [], c2: Blob[] = [];
    r1.ondataavailable = (e) => { if (e.data.size) c1.push(e.data); };
    r2.ondataavailable = (e) => { if (e.data.size) c2.push(e.data); };
    let done = 0;
    const finish = (): void => {
      if (++done < 2) return;
      const bv = new Blob(c1, { type: r1.mimeType || 'video/webm' }), ba = new Blob(c2, { type: r2.mimeType || 'audio/webm' });
      const ext = (r1.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      if (take) URL.revokeObjectURL(take.url);
      const url = URL.createObjectURL(bv);
      vid.src = url;
      vid.play().catch(() => { /* autoplay refused: the controls are there */ });
      take = { bv, ba, url, vName: 'signal-console-loop.' + ext, aName: 'signal-console-sound.' + ((r2.mimeType || '').includes('mp4') ? 'mp4' : 'webm') };
      info.textContent = `${SECONDS} s take · ${(bv.size / 1e6).toFixed(1)} MB · ${r1.mimeType || 'video'}`;
      note.textContent = '';
      panel.hidden = false;
      btn.classList.remove('on');
      btn.disabled = false;
      label.textContent = `Rec ${SECONDS} s`;
      vs.getTracks().forEach((t) => t.stop());
    };
    r1.onstop = finish;
    r2.onstop = finish;
    r1.start();
    r2.start();
    btn.classList.add('on');
    btn.disabled = true;
    let left = SECONDS;
    label.textContent = 'Rec ' + left;
    const iv = setInterval(() => {
      left--;
      label.textContent = 'Rec ' + left;
      if (left <= 0) { clearInterval(iv); r1.stop(); r2.stop(); }
    }, 1000);
  }
  btn.addEventListener('click', record);
  return { toggle: record };
}
