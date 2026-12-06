// The home page's hero (Hero.astro) and the light in its closing band (Home.astro).
// The fruit is the app icon's mandarin, built the way the icon is (tangent/design/icon/mandarin.cjs, variant B):
// drag turns it, a click on a facet presses it in one step (one new version), and the callout names the facet
// under the pointer. Each canvas draws only while it is on screen; with reduced motion the fruit holds still.

import { makeSmoke } from './smoke.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
// System (no data-theme) follows the OS, as the CSS does
const dark = () => { const t = document.documentElement.dataset.theme; return (t ? t === 'dark' : prefersDark.matches) ? 1 : 0; };
// Browsers may take a WebGL context back: the canvas is replaced and its context rebuilt a moment later
const guard = (o, c) => c.addEventListener('webglcontextlost', () => { const n = c.cloneNode(false); c.replaceWith(n); o.cv = n; o.gl = null; setTimeout(() => { o.gl = undefined; }, 1500); }, { once: true });
const watch = (o, el) => { o.on = !('IntersectionObserver' in window); if (!o.on) new IntersectionObserver((es) => { o.on = es[es.length - 1].isIntersecting; o.seen?.(o.on); }).observe(el); };
const shader = (gl, type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh)); return sh; };
const program = (gl, vs, fs) => { const pr = gl.createProgram(); gl.attachShader(pr, shader(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(pr, shader(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); return pr; };
const fit = (c) => { const d = Math.min(window.devicePixelRatio || 1, 1.5), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } };
const NOISE = `float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uTime, uDark, uIn, uB; uniform vec3 uC; uniform sampler2D uSmoke;
out vec4 o;
const vec3 D0 = vec3(.09, .012, .0), D1 = vec3(.95, .2, .01), D2 = vec3(1.2, .06, .12), D3 = vec3(1.7, .8, .1), L0 = vec3(1.9, 1.5, 1.1), L1 = vec3(1.85, .7, .2), L2 = vec3(1.85, .45, .4), L3 = vec3(1.95, 1.2, .3);
${NOISE}
// The colour field behind the fruit. s: height-normalised screen coords; the palette is dark (D) then light (L).
vec3 wall(vec2 s) {
  float t = uTime * .04; vec2 w = s * 1.1 + 1.2 * vec2(fbm(s * .9 + vec2(t, 1.3)), fbm(s * .9 + vec2(4.1, -t)));
  float a = fbm(w + vec2(t, 0.)), b = fbm(w * 1.4 + vec2(5.2, -t));
  vec3 c = mix(mix(D0, L0, 1. - uDark), mix(D1, L1, 1. - uDark), smoothstep(.3, .7, a));
  c = mix(c, mix(D2, L2, 1. - uDark), smoothstep(.45, .8, b));
  c = mix(c, mix(D3, L3, 1. - uDark), smoothstep(.62, .9, a * .5 + b * .5));
  if (uIn >= 1.) return c;
  // arriving: the haze shows only where the smoke has got to (lib/smoke.js); uIn brings in whatever is left at the end
  return mix(mix(vec3(1.87, 1.87, 1.93), vec3(.0035, .0035, .005), uDark), c, mix(smoothstep(.06, .6, texture(uSmoke, vec2(s.x * uRes.y / uRes.x, s.y)).r), 1., uIn));
}
void main() {
  vec2 s = gl_FragCoord.xy / uRes.y, d = s - uC.xy; float r = uC.z;
  vec3 col = mix(mix(vec3(1.87, 1.87, 1.93), vec3(.0035, .0035, .005), uDark), wall(s), smoothstep(0., .3, s.y));   // lands on the page colour (--bg)
  col *= 1. - mix(.22, .6, uDark) * mix(.35, 1., uB) * exp(-dot(d, d) / (r * r) * .8);                    // a darker pool, so an orange fruit reads on an orange field
  vec2 g = vec2(d.x / (r * .8), (d.y + r * .9) / (r * .13)); col *= 1. - .5 * smoothstep(.3, .7, uB) * exp(-dot(g, g));   // contact shadow, once there is something to cast it
  col = col * (2.51 * col + .03) / (col * (2.43 * col + .59) + .14);
  col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) * mix(.014, .022, uDark);
  o = vec4(col, 1.);
}`;

// The fruit arrives as a hologram with a poor signal and is modelled bottom to top (uB 0 to 1). Above the rising
// plane it is wire and scan lines; below it the finished facets, still a projection (scan lines, flicker, dropped
// lines, slices knocked sideways) until the signal settles at the end. uY: the fruit's centre and radius in clip space.
const MESH_VS = `#version 300 es
layout(location=0) in vec3 a; layout(location=1) in vec3 c; uniform vec2 uY; uniform float uB, uTime; out vec3 v, bc; out float h;
void main() { v = c; int k = gl_VertexID % 3; bc = vec3(k == 0, k == 1, k == 2); h = (a.y - uY.x) / uY.y;
  // interference: now and then a band of the picture is knocked sideways for a few frames
  float r = fract(sin(floor(h * 7. + uTime * 2.) * 91.7 + floor(uTime * 11.) * 37.3) * 43758.5);
  gl_Position = vec4(a.x + (uB < 1. ? step(.84, r) * (fract(r * 57.) - .5) * .1 * (1. - uB * uB) : 0.), a.y, a.z, 1.); }`;
const MESH_FS = `#version 300 es
precision highp float;
in vec3 v, bc; in float h; uniform float uB, uTime, uDark; out vec4 o;
float rnd(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
void main() {
  if (uB >= 1.) { o = vec4(v, 1.); return; }
  float e = min(bc.x, min(bc.y, bc.z)), wire = 1. - smoothstep(0., fwidth(e) * 1.6, e);
  float L = mix(-1.15, 1.7, smoothstep(.25, .92, uB)), solid = 1. - smoothstep(L - .05, L, h), left = 1. - smoothstep(.8, 1., uB);   // left: how much of a projection it still is
  float flick = .7 + .3 * step(.3, rnd(floor(uTime * 24.))), scan = .5 + .5 * sin(gl_FragCoord.y * 1.1 - uTime * 7.);
  float drop = step(.9, rnd(floor(gl_FragCoord.y / 4.) + floor(uTime * 13.) * 7.3));                                     // lines that fail to arrive
  float lock = uB < .2 ? step(.45, rnd(floor(uTime * 16.) + 3.)) : 1.;                                                   // it cuts in and out before the signal holds
  vec3 hc = mix(vec3(.85, .3, .04), vec3(1., .8, .52), uDark);
  vec3 body = mix(v, v * (.74 + .34 * scan) + hc * .14, left);
  float ha = (wire * .9 + .06 + .12 * scan) * (gl_FrontFacing ? 1. : .16) * smoothstep(0., .12, uB) * flick * lock * (1. - .85 * drop);   // the far side shows through, faintly
  o = vec4(mix(hc, body, solid) + hc * exp(-abs(h - L) * 26.) * .9, mix(ha, mix(1., (.8 + .2 * flick) * (1. - .55 * drop), left), solid));
}`;

// A level-1 icosphere, squashed, its top sunk, every vertex dented with the same seeded noise, shaded flat into the icon's ten oranges.
function model() {
  const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const n = Math.hypot(a[0], a[1], a[2]); return [a[0] / n, a[1] / n, a[2] / n]; };
  const rot = (p, rx, ry) => { const cy = Math.cos(ry), sy = Math.sin(ry), x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy, cx = Math.cos(rx), sx = Math.sin(rx); return [x1, p[1] * cx - z1 * sx, p[1] * sx + z1 * cx]; };
  const unrot = (p, rx, ry) => { const cx = Math.cos(rx), sx = Math.sin(rx), y1 = p[1] * cx + p[2] * sx, z1 = -p[1] * sx + p[2] * cx, cy = Math.cos(ry), sy = Math.sin(ry); return [p[0] * cy - z1 * sy, y1, p[0] * sy + z1 * cy]; };
  const g = (1 + Math.sqrt(5)) / 2, TILT = .32, SPIN = .35;
  const v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const cache = new Map(), mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!cache.has(k)) { v.push(unit([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); cache.set(k, v.length - 1); } return cache.get(k); };
  const nf = []; for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); } f = nf;
  const rand = rng(7), pts = v.map((p) => { let y = p[1] * .82; if (p[1] > .9) y -= (p[1] - .9) * .6; const k = 1 + (rand() - .5) * .16; return [p[0] * k, y * k, p[2] * k]; });
  // the icon only draws (and only jitters) the facets that face the viewer in its pose; the rest get their jitter afterwards
  const fn = f.map(([a, b, c]) => unit(cross(sub(pts[b], pts[a]), sub(pts[c], pts[a])))), jit = new Array(f.length).fill(null);
  fn.forEach((n, i) => { if (rot(n, TILT, SPIN)[2] > 0) jit[i] = (rand() - .5) * .14; }); jit.forEach((j, i) => { if (j === null) jit[i] = (rand() - .5) * .14; });
  // stem and the two folded leaves, laid out in the icon's own 2D units (1 unit = 1/40 of the radius) and put back into the fruit's space
  const top = rot([0, .7, 0], TILT, SPIN), at = (x, y, z) => unrot([top[0] + x / 40, top[1] - y / 40, top[2] + z], TILT, SPIN), ex = [];
  const quad = (q, col) => { ex.push({ p: [q[0], q[1], q[2]], col }, { p: [q[0], q[2], q[3]], col }); };
  quad([at(-1.6, 1, .1), at(1.6, 1, .1), at(2.6, -6, .1), at(.2, -6.5, .1)], '#5A3210');
  const leaf = (b, tip, w, lit, shade) => { const dx = tip[0] - b[0], dy = tip[1] - b[1], d = Math.hypot(dx, dy), px = -dy / d, py = dx / d, m = [b[0] + dx * .45, b[1] + dy * .45];
    ex.push({ p: [at(b[0], b[1], .12), at(m[0] + px * w, m[1] + py * w, .2), at(tip[0], tip[1], .12)], col: lit }, { p: [at(b[0], b[1], .12), at(tip[0], tip[1], .12), at(m[0] - px * w * .8, m[1] - py * w * .8, .04)], col: shade }); };
  leaf([1.4, -5.5], [31.4, -17.5], 8, '#86C957', '#3F8F2E'); leaf([1.4, -5.5], [-16.6, -19.5], 5.5, '#6DB845', '#2E6E22');
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  // it opens with the facet nearest the viewer already pressed in once
  const te = new Array(f.length).fill(0); let best = -1, first = 0; fn.forEach((n, i) => { const r = rot(n, TILT, SPIN), s = r[2] + r[0] * .35 - r[1] * .2; if (s > best) { best = s; first = i; } });
  te[first] = 1;
  return { pts, f, fn, jit, te, ext: te.slice(), first, ex: ex.map((e) => ({ p: e.p, col: hex(e.col) })), rot, unit, cross, sub, TILT, SPIN,
    pal: ['#5E1F08', '#7C2D12', '#9A3510', '#B8400F', '#D24E0D', '#E8600F', '#F47A24', '#FB9440', '#FFAE5E', '#FFC685'].map(hex), light: unit([-.5, .62, .62]) };
}

export function hero(sec) {
  const M = model(), { rot, unit, cross, sub } = M, call = sec.querySelector('[data-call]');
  const H = { cv: sec.querySelector('canvas'), gl: undefined, p: { x: -999, y: -999, in: false }, ax: 0, ay: still ? 0 : -2.4, drag: null, hov: -1, sel: M.first, face: M.first, ver: 7 };
  const set = (k, v) => sec.querySelectorAll('[data-' + k + ']').forEach((e) => { e.textContent = v; });
  const sync = () => { const f = H.face; set('face-no', String(f + 1).padStart(2, '0')); set('face-n', M.fn[f].map((x) => x.toFixed(2)).join(' ')); set('face-off', (M.te[f] * 1.5).toFixed(1)); set('ver', H.ver); };
  const pos = (e) => { const c = H.cv, r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * c.clientWidth / r.width, y: (e.clientY - r.top) * c.clientHeight / r.height }; };
  sec.addEventListener('pointermove', (e) => { const q = pos(e); if (H.drag) { const dx = q.x - H.drag.x, dy = q.y - H.drag.y; H.ay += dx * .008; H.ax = Math.max(-1.1, Math.min(1.1, H.ax + dy * .008)); H.drag.moved += Math.abs(dx) + Math.abs(dy); H.drag.x = q.x; H.drag.y = q.y; } H.p = { x: q.x, y: q.y, in: true }; });
  sec.addEventListener('pointerleave', () => { H.p.in = false; H.drag = null; });
  sec.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; const q = pos(e); H.drag = { x: q.x, y: q.y, moved: 0 }; });
  // a click (not a drag) on a facet presses it in one step: that is one new version
  sec.addEventListener('pointerup', () => { const dr = H.drag; H.drag = null; if (dr && dr.moved < 6 && H.hov >= 0) { M.te[H.hov] = (M.te[H.hov] + 1) % 3; H.sel = H.face = H.hov; H.ver++; sync(); } });
  // the header lies open over the hero and becomes the floating pill once the hero has scrolled away
  const bar = document.querySelector('.site-header');
  H.seen = (on) => bar?.classList.toggle('at-hero', on);
  watch(H, sec); sync();

  const init = (c) => {
    const gl = c.getContext('webgl2', { antialias: true, alpha: false }); if (!gl) return null; H.smoke = undefined;
    H.bgP = program(gl, '#version 300 es\nlayout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}', FRAG);
    H.meshP = program(gl, MESH_VS, MESH_FS);
    H.bgB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, H.bgB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    H.meshB = gl.createBuffer(); H.u = (n) => gl.getUniformLocation(H.bgP, n); H.um = (n) => gl.getUniformLocation(H.meshP, n);
    return gl;
  };

  return (t) => {
    const c = H.cv; if (!H.on || !c.clientWidth) return;
    // on small screens, once it has arrived and nobody is turning it, every other frame is enough
    if (c.clientWidth < 960 && H.smoke === null && !H.drag && (H.odd = !H.odd)) return;
    if (H.gl === undefined) { H.gl = init(c); if (H.gl) guard(H, c); } const gl = H.gl; if (!gl) return;
    const w = c.clientWidth, h = c.clientHeight; fit(c);
    const dt = Math.min(.05, t - (H.last || t)); H.last = t;
    // the arrival, in seconds since the first frame (none with reduced motion): the haze pours in, then the hologram is modelled
    H.t0 ??= t; const ti = still ? 99 : t - H.t0, build = Math.max(0, Math.min(1, (ti - 1.2) / 5.5)); if (H.smoke === undefined) H.smoke = ti < 1 ? makeSmoke(gl, w / h, w < 960) : null;
    const ein = H.smoke ? Math.max(0, Math.min(1, (ti - 11) / 3)) : 1;
    const wide = w > 900, cx = wide ? w * .72 : w * .5, cy = wide ? h * .47 : h * .25, R = wide ? Math.min(h * .31, w * .2) : Math.min(w * .24, h * .16);
    // left alone it sways around the icon's own pose; a drag turns it freely and it eases back
    if (!H.drag) { const k = Math.min(1, dt * 1.4), sw = still ? 0 : 1; H.ay += (Math.sin(t * .25) * .45 * sw - H.ay) * k; H.ax += (Math.sin(t * .19) * .1 * sw - H.ax) * k; }
    const rx = M.TILT + H.ax, ry = M.SPIN + H.ay;
    const P = M.pts.map((p) => p.slice());
    M.f.forEach((fc, i) => { const e = M.ext[i] += (M.te[i] - M.ext[i]) * Math.min(1, dt * 7); if (e > .001) fc.forEach((vi) => { for (let k = 0; k < 3; k++) P[vi][k] -= M.fn[i][k] * e * .07; }); });
    const V = P.map((p) => rot(p, rx, ry)), sx = (p) => cx + p[0] * R, sy = (p) => cy - p[1] * R;
    const N = M.f.map(([a, b, cc]) => unit(cross(sub(V[b], V[a]), sub(V[cc], V[a]))));
    const p = H.p; H.hov = -1;
    if (p.in && !(H.drag && H.drag.moved > 6)) { let bz = -1e9; M.f.forEach(([a, b, cc], i) => { if (N[i][2] <= 0) return; const A = V[a], B = V[b], C = V[cc];
        const s1 = (sx(B) - sx(A)) * (p.y - sy(A)) - (sy(B) - sy(A)) * (p.x - sx(A)), s2 = (sx(C) - sx(B)) * (p.y - sy(B)) - (sy(C) - sy(B)) * (p.x - sx(B)), s3 = (sx(A) - sx(C)) * (p.y - sy(C)) - (sy(A) - sy(C)) * (p.x - sx(C));
        if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) { const z = A[2] + B[2] + C[2]; if (z > bz) { bz = z; H.hov = i; } } }); }
    sec.style.cursor = H.drag ? 'grabbing' : H.hov >= 0 ? 'pointer' : 'grab';
    const face = H.hov >= 0 ? H.hov : H.sel; if (face !== H.face) { H.face = face; sync(); }
    const out = new Float32Array((M.f.length + M.ex.length) * 18); let o = 0;
    const put = (q, col) => { out[o++] = sx(q) / w * 2 - 1; out[o++] = 1 - sy(q) / h * 2; out[o++] = -q[2] * .4; out[o++] = col[0]; out[o++] = col[1]; out[o++] = col[2]; };
    M.f.forEach(([a, b, cc], i) => { const n = N[i], lum = (n[0] * M.light[0] + n[1] * M.light[1] + n[2] * M.light[2]) * .85 + .15 + M.jit[i];
      let col = M.pal[Math.max(0, Math.min(9, Math.round(lum * 9)))]; const mark = Math.max(i === H.hov ? .45 : 0, Math.min(1, M.ext[i]) * .3);   // pointed-at or edited facets lift toward cream
      if (mark) col = col.map((x, k) => x + ([1, .93, .8][k] - x) * mark);
      put(V[a], col); put(V[b], col); put(V[cc], col); });
    M.ex.forEach((e) => e.p.forEach((q) => put(rot(q, rx, ry), e.col)));
    gl.viewport(0, 0, c.width, c.height); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(H.bgP); gl.bindBuffer(gl.ARRAY_BUFFER, H.bgB); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (H.smoke) { H.smoke.step(ti, dt); gl.useProgram(H.bgP); gl.viewport(0, 0, c.width, c.height); gl.bindTexture(gl.TEXTURE_2D, H.smoke.tex()); if (ein >= 1) { H.smoke.free(); H.smoke = null; } }
    gl.uniform2f(H.u('uRes'), c.width, c.height); gl.uniform1f(H.u('uTime'), still ? 0 : t % 100); gl.uniform1f(H.u('uDark'), dark()); gl.uniform3f(H.u('uC'), cx / h, 1 - cy / h, R / h); gl.uniform1f(H.u('uIn'), ein); gl.uniform1f(H.u('uB'), build);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(H.meshP); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(H.um('uY'), 1 - cy / h * 2, R / h * 2); gl.uniform1f(H.um('uB'), build); gl.uniform1f(H.um('uTime'), t % 100); gl.uniform1f(H.um('uDark'), dark());
    gl.bindBuffer(gl.ARRAY_BUFFER, H.meshB); gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, out.length / 6);
    if (call) { const [a, b, cc] = M.f[face], q = [0, 1, 2].map((k) => (V[a][k] + V[b][k] + V[cc][k]) / 3);
      call.style.transform = 'translate(' + sx(q).toFixed(1) + 'px,' + sy(q).toFixed(1) + 'px)'; call.style.opacity = N[face][2] > .2 && wide && build >= 1 ? 1 : 0; }
  };
}

// The closing band: the hero's blueprint floor, running toward the horizon in white over the accent
export function band(cv) {
  const B = { cv, gl: undefined }; watch(B, cv);
  return (t) => {
    const b = B.cv; if (!B.on || !b.clientWidth) return;
    if (B.gl === undefined) { const gl = B.gl = b.getContext('webgl2') || null; if (!gl) return; guard(B, b);
      const pr = program(gl, '#version 300 es\nlayout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}', `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uTime; out vec4 o;
void main() {
  vec2 p = (gl_FragCoord.xy - vec2(uRes.x * .5, uRes.y * 1.12)) / uRes.y; float z = 1. / max(-p.y, 1e-3);
  vec2 g = vec2(p.x * z, z + uTime * .12) * 1.6, d = abs(fract(g - .5) - .5), w = fwidth(g) * 1.2;
  float a = max(1. - smoothstep(0., w.x, d.x), 1. - smoothstep(0., w.y, d.y)) * .3 * exp(-z * .2) * mix(.4, 1., smoothstep(.15, .8, gl_FragCoord.x / uRes.x));   // quieter under the copy
  o = vec4(a);
}`); gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      B.u = (n) => gl.getUniformLocation(pr, n); }
    const gl = B.gl; if (!gl) return; fit(b);
    gl.viewport(0, 0, b.width, b.height); gl.uniform2f(B.u('uRes'), b.width, b.height); gl.uniform1f(B.u('uTime'), still ? 0 : t % 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const frames = [document.querySelector('[data-hero]'), document.querySelector('[data-band]')].map((el, i) => el && (i ? band : hero)(el)).filter(Boolean);
if (frames.length) { const loop = (ts) => { requestAnimationFrame(loop); frames.forEach((f) => f(ts / 1000)); }; requestAnimationFrame(loop); }
