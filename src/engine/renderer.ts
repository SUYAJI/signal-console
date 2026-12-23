// The picture: WebGL2 programs, the feedback loop's render targets, the engines and the reader.
// The drawing code is 0.4's, moved here unchanged apart from types and the shared state object.

import { FULL_VS, BEAM_VS, BEAM_FS, WAVES_FS, RASTER_FS, PART_UPDATE_FS, PART_VS, PART_FS, FIELD_FS, LOOP_FS, VIEW_FS, COLUMN_FS, STATS_FS } from './shaders';
import { NPTS, ROWS, SW, SH, type Core } from './core';

export interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }
interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
/** A small live view inside a module panel. `grid` and `field` are drawn on the GPU; the rest draw themselves. */
export interface View { kind: string; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; visible(): boolean; draw?(): void }

export type Renderer = ReturnType<typeof createRenderer>;

export function createRenderer(canvas: HTMLCanvasElement, core: Core) {
  const { P, S, st, bufX, bufY, column, statMap, meas } = core;
  const context = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!context) throw new Error('WebGL2 is not available in this browser.');
  const gl: WebGL2RenderingContext = context;
  const halfFloat = !!gl.getExtension('EXT_color_buffer_float');
  const FMT = halfFloat ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
  const FMT8 = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];

  function compile(type: number, src: string): WebGLShader {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
    return s;
  }
  function program(vs: string, fs: string): Prog {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program link failed');
    const u: Record<string, WebGLUniformLocation | null> = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i)!; const loc = gl.getUniformLocation(p, a.name); u[a.name] = loc; if (a.name.endsWith('[0]')) u[a.name.slice(0, -3)] = loc; }
    return { p, u };
  }

  const prog = {
    beam: program(BEAM_VS, BEAM_FS), loop: program(FULL_VS, LOOP_FS), view: program(FULL_VS, VIEW_FS),
    col: program(FULL_VS, COLUMN_FS), stats: program(FULL_VS, STATS_FS),
    waves: program(FULL_VS, WAVES_FS), raster: program(FULL_VS, RASTER_FS), field: program(FULL_VS, FIELD_FS),
    // FLOW keeps its particles in float textures; without them it falls back to FIGURE
    pupd: halfFloat ? program(FULL_VS, PART_UPDATE_FS) : null, part: halfFloat ? program(PART_VS, PART_FS) : null,
  };

  const vaoEmpty = gl.createVertexArray();
  const pts = new Float32Array(NPTS * 2);
  const vaoBeam = gl.createVertexArray();
  gl.bindVertexArray(vaoBeam);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, pts.byteLength, gl.DYNAMIC_DRAW);
  const aP = gl.getAttribLocation(prog.beam.p, 'aP');
  gl.enableVertexAttribArray(aP);
  gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(vaoEmpty);

  function makeTarget(w: number, h: number, fmt: number[] = FMT): Target {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], w, h, 0, fmt[1], fmt[2], null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h };
  }
  const free = (t?: Target): void => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };

  const COL = makeTarget(1, ROWS, FMT8), STATS = makeTarget(SW, SH, FMT8);
  const colPix = new Uint8Array(ROWS * 4), statPix = new Uint8Array(SW * SH * 4);

  // The signal as a texture (x in R, y in G) : the RASTER and FLOW engines read it on the GPU.
  const sigTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sigTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 4096, 1, 0, gl.RG, gl.FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sigPix = new Float32Array(4096 * 2);
  // Particle state for FLOW : position + velocity per texel, ping-pong.
  const PW = 128, PN = PW * PW;
  let PA: Target | null = null, PB: Target | null = null;
  if (halfFloat) { PA = makeTarget(PW, PW); PB = makeTarget(PW, PW); for (const t of [PA, PB]) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); } }
  let fieldPhase = 0;

  let W = 0, H = 0;
  let A!: Target, B!: Target, BEAM!: Target;
  function resize(): void {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width * st.PR)), h = Math.max(180, Math.round(r.height * st.PR));
    if (w === W && h === H) return;
    W = w; H = h; canvas.width = W; canvas.height = H;
    free(A); free(B); free(BEAM);
    A = makeTarget(W, H); B = makeTarget(W, H); BEAM = makeTarget(W, H);
  }
  function clearLoop(): void { for (const t of [A, B]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // One step of the feedback loop: the last frame is moved, faded and the new field is added (A -> B).
  function stepLoop(beamColor: number[]): void {
    // loop A -> B
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.fb);
    gl.viewport(0, 0, W, H);
    const lu = prog.loop.u; gl.useProgram(prog.loop.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform1i(lu.uPrev, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, BEAM.tex); gl.uniform1i(lu.uBeam, 1);
    gl.uniform2f(lu.uRes, W, H); gl.uniform2f(lu.uCenter, S.cx, S.cy);
    gl.uniform1f(lu.uZoom, S.zoom); gl.uniform1f(lu.uRot, S.rotate); gl.uniform1f(lu.uPersist, S.persist);
    gl.uniform1f(lu.uMirror, S.mirror); gl.uniform1f(lu.uGrow, S.grow); gl.uniform1f(lu.uBlur, S.blur); gl.uniform1f(lu.uHueDrift, S.shift);
    gl.uniform1f(lu.uHold, st.hold ? 1 : 0); gl.uniform3fv(lu.uBeamColor, beamColor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    [A, B] = [B, A];
  }

  // The reader: the column under the playhead (for the score voice) and a brightness map (for the chord).
  // Both are drawn into tiny targets (1x24 and 32x18) and copied back each frame. The copy waits on the graphics card;
  // a non-blocking copy through a pixel buffer and a fence is the known improvement and is not in place yet.
  function useColumn(): void {
    for (let i = 0; i < ROWS; i++) column[i] = colPix[i * 4] / 255;
  }
  function useStats(): void {
    let sum = 0, mx = 0, my = 0;
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { const v = statPix[(j * SW + i) * 4] / 255; statMap[j * SW + i] = v; sum += v; mx += v * (i + 0.5) / SW; my += v * (j + 0.5) / SH; }
    const lvl = sum / (SW * SH);
    if (sum > 1e-4) {
      const cx = mx / sum, cy = my / sum; let vx = 0, vy = 0;
      for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { const v = statMap[j * SW + i]; vx += v * Math.pow((i + 0.5) / SW - cx, 2); vy += v * Math.pow((j + 0.5) / SH - cy, 2); }
      meas.cx += (cx - meas.cx) * 0.25; meas.cy += (cy - meas.cy) * 0.25;
      meas.sx += (Math.sqrt(vx / sum) - meas.sx) * 0.25; meas.sy += (Math.sqrt(vy / sum) - meas.sy) * 0.25;
    }
    meas.level += (lvl - meas.level) * 0.25;
  }
  function drawColumn(): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, COL.fb);
    gl.viewport(0, 0, 1, ROWS);
    gl.useProgram(prog.col.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.uniform1i(prog.col.u.uTex, 0); gl.uniform1f(prog.col.u.uPlay, st.playX); gl.uniform1f(prog.col.u.uRows, ROWS);
    gl.uniform2f(prog.col.u.uTexel, 1 / W, 1 / H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function drawStats(): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, STATS.fb);
    gl.viewport(0, 0, SW, SH);
    gl.useProgram(prog.stats.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.uniform1i(prog.stats.u.uTex, 0); gl.uniform2f(prog.stats.u.uCells, SW, SH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function readLoop(): void {
    drawColumn();
    gl.readPixels(0, 0, 1, ROWS, gl.RGBA, gl.UNSIGNED_BYTE, colPix);
    useColumn();
    drawStats();
    gl.readPixels(0, 0, SW, SH, gl.RGBA, gl.UNSIGNED_BYTE, statPix);
    useStats();
  }

  // The engine turns this frame's signal into the field that is injected into the loop (the BEAM target).
  // Every engine goes through the same loop and reader afterwards, so Loop, Harmony, Voices and Out act on all of them.
  function drawField(dt: number): void {
    const engine = (P.engine === 3 && !halfFloat) ? 0 : P.engine;
    gl.bindFramebuffer(gl.FRAMEBUFFER, BEAM.fb);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const gain = S.inject;
    if (engine === 1 || engine === 2 || engine === 3) {
      for (let i = 0; i < NPTS; i++) { sigPix[2 * i] = bufX[i]; sigPix[2 * i + 1] = bufY[i]; }
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sigTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4096, 1, gl.RG, gl.FLOAT, sigPix);
    }
    if (engine === 0) {
      for (let i = 0; i < NPTS; i++) { pts[2 * i] = bufX[i]; pts[2 * i + 1] = bufY[i]; }
      gl.useProgram(prog.beam.p);
      gl.bindVertexArray(vaoBeam);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pts);
      gl.uniform1f(prog.beam.u.uAspect, W / H); gl.uniform1f(prog.beam.u.uPt, (1.4 + 3.2 * S.detail) * st.PR); gl.uniform1f(prog.beam.u.uInt, (0.12 + 0.3 * S.energy) * gain);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, NPTS);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vaoEmpty);
    } else if (engine === 1) {
      const n = st.lowPerf ? 7 : 12, src = new Float32Array(24), asp = W / H;
      for (let i = 0; i < n; i++) { const k = Math.floor(i / n * NPTS); src[2 * i] = bufX[k] * 0.92 / asp; src[2 * i + 1] = bufY[k] * 0.92; }
      fieldPhase += (0.4 + 7 * S.energy * S.energy) * dt * 6.2831853 * 0.5;
      const u = prog.waves.u; gl.useProgram(prog.waves.p);
      gl.uniform2f(u.uRes, W, H); gl.uniform2fv(u.uSrc, src); gl.uniform1i(u.uN, n);
      gl.uniform1f(u.uK, 10 + 70 * S.detail); gl.uniform1f(u.uPhase, fieldPhase); gl.uniform1f(u.uGain, (0.2 + 0.6 * S.energy) * gain);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (engine === 2) {
      fieldPhase += (S.energy * S.energy * 0.6) * dt;
      const u = prog.raster.u; gl.useProgram(prog.raster.p);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sigTex); gl.uniform1i(u.uSig, 2);
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uSpan, 0.35 + 1.6 * S.detail); gl.uniform1f(u.uLines, 3 + 40 * S.detail);
      gl.uniform1f(u.uSharp, 6 + 30 * S.energy); gl.uniform1f(u.uGain, (0.35 + 0.5 * S.energy) * gain); gl.uniform1f(u.uPhase, fieldPhase);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      // update particles
      gl.bindFramebuffer(gl.FRAMEBUFFER, PB!.fb); gl.viewport(0, 0, PW, PW);
      const u = prog.pupd!.u; gl.useProgram(prog.pupd!.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, PA!.tex); gl.uniform1i(u.uPos, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform1i(u.uLoop, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sigTex); gl.uniform1i(u.uSig, 2);
      fieldPhase += (0.01 + 0.06 * S.energy) * dt;   // homes slide along the figure, so the swarm travels it
      gl.uniform2f(u.uRes, PW, PW); gl.uniform1f(u.uInit, st.partInit ? 1 : 0); gl.uniform1f(u.uSeed, fieldPhase);
      gl.uniform1f(u.uSpeed, 0.35 + 2.2 * S.energy); gl.uniform1f(u.uTime, performance.now() / 1000); gl.uniform1f(u.uAsp, W / H); gl.uniform1f(u.uCurl, 0.01 + 0.05 * S.detail);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [PA, PB] = [PB, PA]; st.partInit = false;
      // draw them
      gl.bindFramebuffer(gl.FRAMEBUFFER, BEAM.fb); gl.viewport(0, 0, W, H);
      const pu = prog.part!.u; gl.useProgram(prog.part!.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, PA!.tex); gl.uniform1i(pu.uPos, 0);
      gl.uniform1i(pu.uW, PW); gl.uniform1f(pu.uPt, (1.6 + 2.0 * S.detail) * st.PR); gl.uniform1f(pu.uInt, (0.25 + 0.4 * S.energy) * gain);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, st.lowPerf ? PN >> 1 : PN);
      gl.disable(gl.BLEND);
    }
  }

  // Draw any open panel views, then the picture itself.
  function present(views: View[]): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const vu = prog.view.u; gl.useProgram(prog.view.p);
    gl.uniform1i(vu.uTex, 0); gl.uniform2f(vu.uCenter, S.cx, S.cy);
    gl.uniform1f(vu.uZoom, S.zoom); gl.uniform1f(vu.uRot, S.rotate); gl.uniform1f(vu.uMirror, S.mirror);
    for (const v of views) {
      if (!v.visible()) continue;
      if (v.kind === 'grid') {
        const tw = Math.min(v.canvas.width, W), th = Math.min(v.canvas.height, H);   // the picture can be smaller than the view on a phone
        gl.viewport(0, 0, tw, th); gl.uniform2f(vu.uRes, tw, th); gl.uniform1i(vu.uMode, 2);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        v.ctx.drawImage(canvas, 0, H - th, tw, th, 0, 0, v.canvas.width, v.canvas.height);
      } else if (v.kind === 'field') {
        const tw = Math.min(v.canvas.width, W), th = Math.min(v.canvas.height, H);   // the picture can be smaller than the view on a phone
        gl.viewport(0, 0, tw, th); gl.useProgram(prog.field.p); gl.uniform1i(prog.field.u.uTex, 0); gl.uniform2f(prog.field.u.uRes, tw, th);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, BEAM.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        v.ctx.drawImage(canvas, 0, H - th, tw, th, 0, 0, v.canvas.width, v.canvas.height);
        gl.useProgram(prog.view.p);
      } else if (v.draw) v.draw();
    }
    gl.viewport(0, 0, W, H); gl.uniform2f(vu.uRes, W, H); gl.uniform1i(vu.uMode, 0);
    gl.uniform1f(vu.uPlay, st.playX); gl.uniform1f(vu.uShowPlay, st.showReader ? 1 : 0);   // the score always reads the playhead column; drawing the line is optional
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    gl, halfFloat, resize, clearLoop, stepLoop, readLoop, drawField, present,
    get width() { return W; },
    get height() { return H; },
    /** Rebuild the loop's targets at the current scale (used when dropping to low-performance mode). */
    rebuild(): void { W = 0; H = 0; resize(); },
  };
}
