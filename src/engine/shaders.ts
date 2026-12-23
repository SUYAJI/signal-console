// GLSL for the picture: the engines, the feedback loop, the reader and the final view.
// Moved unchanged from 0.4.

export const COMMON = `
float luma(vec3 c){ return dot(c, vec3(.3,.59,.11)); }
float soft(vec3 c){ return 1.0 - exp(-luma(c)); }
vec3 hueRot(vec3 c, float a){ const vec3 k = vec3(0.57735027); float ca = cos(a), sa = sin(a);
  return max(c*ca + cross(k,c)*sa + k*dot(k,c)*(1.0-ca), 0.0); }`;
export const FULL_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

// Beam: every vertex is one audio sample pair, so the picture is drawn from the same samples you hear.
export const BEAM_VS = `#version 300 es
in vec2 aP; uniform float uAspect, uPt;
void main(){ gl_Position = vec4(aP.x*0.92/uAspect, aP.y*0.92, 0.0, 1.0); gl_PointSize = uPt; }`;
export const BEAM_FS = `#version 300 es
precision highp float; uniform float uInt; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; o = vec4(vec3(exp(-dot(d,d)*16.0)*uInt), 1.0); }`;

// ---------- engines : four ways the same x/y signal becomes light ----------
// WAVES : ripples radiate from points along the figure and interfere. Detail = wavelength, Energy = phase speed and contrast.
export const WAVES_FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uSrc[12]; uniform float uK, uPhase, uGain; uniform int uN;
out vec4 o;
void main(){
  vec2 asp = vec2(uRes.x/uRes.y, 1.0);
  vec2 p = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * asp;
  float s = 0.0;
  for (int i = 0; i < 12; i++) { if (i >= uN) break; float d = length(p - uSrc[i] * asp); s += cos(d * uK - uPhase) / (1.0 + d * 1.8); }
  s /= float(uN);
  float v = pow(max(s, 0.0) * 2.2, 2.0) * uGain;
  o = vec4(vec3(v), 1.0);
}`;
// RASTER : the two signals as a video-synth raster. x(t) is drawn row by row, y(t) column by column, and their product weaves a moire.
export const RASTER_FS = `#version 300 es
precision highp float;
uniform sampler2D uSig; uniform vec2 uRes; uniform float uSpan, uLines, uSharp, uGain, uPhase;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  float x = texture(uSig, vec2(fract(uv.y * uSpan + uPhase), 0.5)).r;      // x signal along the rows
  float y = texture(uSig, vec2(fract(uv.x * uSpan * asp), 0.5)).g;          // y signal along the columns
  float px = (uv.x * 2.0 - 1.0) * asp, py = uv.y * 2.0 - 1.0;
  float tx = exp(-pow((px - x * asp * 0.92) * uSharp, 2.0));
  float ty = exp(-pow((py - y * 0.92) * uSharp, 2.0));
  float weave = 0.5 + 0.5 * cos((x + y) * uLines + px * uLines * 0.35);
  float v = (tx + ty) * 1.1 + weave * weave * weave * 0.09;
  o = vec4(vec3(v * uGain), 1.0);
}`;
// FLOW : a field of particles. Each one is tied to a point of the figure by a soft spring and pushed along the loop's own brightness contours.
export const PART_UPDATE_FS = `#version 300 es
precision highp float;
uniform sampler2D uPos, uLoop, uSig; uniform vec2 uRes; uniform float uInit, uSeed, uSpeed, uTime, uAsp, uCurl;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lum(vec2 uv){ vec3 c = texture(uLoop, uv).rgb; return 1.0 - exp(-dot(c, vec3(.3,.59,.11))); }
void main(){
  vec2 id = floor(gl_FragCoord.xy);
  float n = uRes.x * uRes.y, i = id.y * uRes.x + id.x;
  // this particle's home : one sample of the signal, placed like the beam
  vec2 sg = texture(uSig, vec2(fract(i * 0.6180339887 + uSeed), 0.5)).rg;
  vec2 home = vec2(0.5 + 0.46 * sg.x / uAsp, 0.5 + 0.46 * sg.y);
  vec4 st = texture(uPos, (id + 0.5) / uRes);
  vec2 pos = st.xy, vel = st.zw;
  if (uInit > 0.5) { pos = home + (vec2(hash(id + uSeed), hash(id.yx + uSeed * 1.7)) - 0.5) * 0.3; vel = vec2(0.0); }
  vec2 e = vec2(2.0 / 512.0);
  vec2 g = vec2(lum(pos + vec2(e.x, 0.)) - lum(pos - vec2(e.x, 0.)), lum(pos + vec2(0., e.y)) - lum(pos - vec2(0., e.y)));
  vec2 curl = vec2(-g.y, g.x) * uCurl;
  vec2 spring = (home - pos) * 0.035;
  float a = hash(id * 0.37 + floor(uTime * 0.5)) * 6.2831853;
  vec2 jitter = vec2(cos(a), sin(a)) * 0.00012;
  vel = vel * 0.86 + (spring + curl + jitter) * uSpeed;
  pos += vel;
  if (pos.x < -0.05 || pos.x > 1.05 || pos.y < -0.05 || pos.y > 1.05 || hash(id + fract(uTime)) < 0.002) { pos = home + (vec2(hash(id + uTime), hash(id.yx - uTime)) - 0.5) * 0.08; vel = vec2(0.0); }
  o = vec4(pos, vel);
}`;
export const PART_VS = `#version 300 es
uniform sampler2D uPos; uniform int uW; uniform float uPt;
out float vSpd;
void main(){ ivec2 id = ivec2(gl_VertexID % uW, gl_VertexID / uW); vec4 st = texelFetch(uPos, id, 0);
  vSpd = length(st.zw); gl_Position = vec4(st.xy * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = uPt; }`;
export const PART_FS = `#version 300 es
precision highp float; uniform float uInt; in float vSpd; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; float k = exp(-dot(d,d)*14.0); o = vec4(vec3(k * uInt * (0.6 + min(vSpd * 90.0, 1.4))), 1.0); }`;
// Field view : what an engine hands to the loop this frame (Program module, inside).
export const FIELD_FS = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; out vec4 o;
void main(){ float v = texture(uTex, gl_FragCoord.xy / uRes).r; v = 1.0 - exp(-v * 2.0); o = vec4(vec3(v) * vec3(0.92, 0.86, 0.72), 1.0); }`;

// Loop: previous frame, transformed, warped by its own brightness, decayed, tinted, plus the beam.
export const LOOP_FS = `#version 300 es
precision highp float;
uniform sampler2D uPrev, uBeam; uniform vec2 uRes, uCenter;
uniform float uZoom, uRot, uPersist, uMirror, uGrow, uBlur, uHueDrift, uHold; uniform vec3 uBeamColor;
out vec4 o; ${COMMON}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; vec2 asp = vec2(uRes.x/uRes.y, 1.0);
  vec2 p = (uv - uCenter) * asp;
  if (uMirror > 0.5) p.x = abs(p.x);
  float c = cos(uRot), s = sin(uRot);
  vec2 q = (mat2(c, s, -s, c) * p / uZoom) / asp + uCenter;
  vec2 e = 3.0 / uRes;
  vec2 g = vec2(soft(texture(uPrev, q+vec2(e.x,0.)).rgb) - soft(texture(uPrev, q-vec2(e.x,0.)).rgb),
                soft(texture(uPrev, q+vec2(0.,e.y)).rgb) - soft(texture(uPrev, q-vec2(0.,e.y)).rgb));
  q += g * uGrow * 0.012;
  vec3 col = texture(uPrev, q).rgb;
  vec2 b = 1.25 / uRes;
  vec3 avg = (texture(uPrev, q+vec2(b.x,0.)).rgb + texture(uPrev, q-vec2(b.x,0.)).rgb + texture(uPrev, q+vec2(0.,b.y)).rgb + texture(uPrev, q-vec2(0.,b.y)).rgb) * 0.25;
  col = mix(col, avg, uBlur);
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) col = vec3(0.0);
  col = hueRot(col, uHueDrift * 6.2831853) * uPersist;
  col += texture(uBeam, uv).r * uBeamColor * (1.0 - uHold);
  o = vec4(min(col, vec3(12.0)), 1.0);
}`;

// View: the main output (mode 0) and the loop's motion grid (mode 2).
export const VIEW_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes, uCenter; uniform int uMode;
uniform float uPlay, uShowPlay, uZoom, uRot, uMirror;
out vec4 o; ${COMMON}
vec3 tone(vec3 c){ c = 1.0 - exp(-c); float l = luma(c); return pow(clamp(mix(vec3(l), c, 0.85), 0.0, 1.0), vec3(0.9)); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; vec3 c;
  if (uMode == 0) {
    c = tone(texture(uTex, uv).rgb);
    float px = 1.0 / uRes.x;
    c += vec3(0.9, 0.88, 0.8) * smoothstep(1.5*px, 0.0, abs(uv.x - uPlay)) * 0.35 * uShowPlay;
  } else {
    vec2 asp = vec2(uRes.x/uRes.y, 1.0); vec2 q = uv; bool out_ = false;
    mat2 R = mat2(cos(uRot), sin(uRot), -sin(uRot), cos(uRot)) / uZoom;
    for (int i = 0; i < 40; i++) {
      vec2 p = (q - uCenter) * asp; p.x = mix(p.x, abs(p.x), step(0.5, uMirror));
      q = (R * p) / asp + uCenter;
      out_ = out_ || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0;
    }
    vec2 gq = q * asp * 6.0;
    vec2 d = abs(fract(gq - 0.5) - 0.5) / max(fwidth(gq), vec2(1e-4));
    float line = 1.0 - min(min(d.x, d.y), 1.0);
    c = out_ ? vec3(0.09, 0.05, 0.05) : vec3(0.04) + line * vec3(0.85, 0.82, 0.74);
    c += smoothstep(0.025, 0.0, length((uv - uCenter) * asp)) * 0.8;
  }
  o = vec4(c, 1.0);
}`;

// Reader A: the column under the playhead, as 24 bands (the score).
export const COLUMN_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uPlay, uRows; uniform vec2 uTexel;
out vec4 o; ${COMMON}
void main(){
  float row = gl_FragCoord.y - 0.5; float acc = 0.0;
  for (int j = 0; j < 6; j++) for (int i = -2; i <= 2; i++) {
    vec2 uv = vec2(uPlay + float(i) * 2.0 * uTexel.x, (row + (float(j) + 0.5) / 6.0) / uRows);
    acc += soft(texture(uTex, uv).rgb);
  }
  o = vec4(vec3(acc / 30.0), 1.0);
}`;
// Reader B: the whole loop reduced to a 32 x 18 brightness map (for centroid, spread, level).
export const STATS_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uCells;
out vec4 o; ${COMMON}
void main(){
  vec2 cell = floor(gl_FragCoord.xy); float acc = 0.0;
  for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++) {
    vec2 uv = (cell + (vec2(float(i), float(j)) + 0.5) / 6.0) / uCells;
    acc += soft(texture(uTex, uv).rgb);
  }
  o = vec4(vec3(acc / 36.0), 1.0);
}`;
