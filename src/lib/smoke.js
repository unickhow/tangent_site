// The smoke of the hero's arrival: a small 2D fluid solver on the hero's own WebGL2 context. It is Jos Stam's
// "stable fluids", laid out the way Pavel Dobryakov's WebGL-Fluid-Simulation (MIT) lays it out: advect, curl and
// vorticity confinement, divergence, pressure (Jacobi), gradient subtraction. A thin jet is poured in at the top
// centre; the solver does the rest (the stream, its rolling head, the spread). The caller reads the dye as a mask.
// The caller must have the full-screen triangle bound at attribute 0, and restores its own program and viewport after step().

const VS = `#version 300 es
layout(location=0) in vec2 a; out vec2 v; void main() { v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec2 px; uniform sampler2D A, B;
#define X vec2(px.x, 0.)
#define Y vec2(0., px.y)
`;
const FS = {
  // B carried along the velocity A. With grow, the dye also creeps into the air around it, as smoke thickens and spreads.
  advect: `uniform float dt, keep, grow; void main() { vec2 c = v - dt * texture(A, v).xy * px; vec4 x = texture(B, c);
    if (grow > 0.) { float n = (texture(B, c + X * 2.).r + texture(B, c - X * 2.).r + texture(B, c + Y * 2.).r + texture(B, c - Y * 2.).r) * .25;
      x.r = mix(x.r, n, min(.25, grow * .12)); x.r += grow * dt * n * (1. - min(x.r, 1.)); }
    o = keep * x; }`,
  splat: `uniform vec2 at; uniform vec3 val; uniform float rad, asp; void main() { vec2 p = v - at; p.x *= asp; o = mix(texture(A, v), vec4(val, 1.), exp(-dot(p, p) / rad)); }`,
  curl: `void main() { o = vec4(.5 * (texture(A, v + X).y - texture(A, v - X).y - texture(A, v + Y).x + texture(A, v - Y).x), 0., 0., 1.); }`,
  vort: `uniform float dt, curl; void main() { float L = texture(B, v - X).r, R = texture(B, v + X).r, T = texture(B, v + Y).r, D = texture(B, v - Y).r;
    vec2 f = .5 * vec2(abs(T) - abs(D), abs(R) - abs(L)); f = f / (length(f) + 1e-4) * curl * texture(B, v).r; f.y = -f.y;
    o = vec4(texture(A, v).xy + f * dt, 0., 1.); }`,
  div: `void main() { vec2 C = texture(A, v).xy; float L = texture(A, v - X).x, R = texture(A, v + X).x, T = texture(A, v + Y).y, D = texture(A, v - Y).y;
    if (v.x - px.x < 0.) L = -C.x; if (v.x + px.x > 1.) R = -C.x; if (v.y + px.y > 1.) T = -C.y; if (v.y - px.y < 0.) D = -C.y;   // walls
    o = vec4(.5 * (R - L + T - D), 0., 0., 1.); }`,
  pres: `void main() { o = vec4((texture(A, v - X).r + texture(A, v + X).r + texture(A, v + Y).r + texture(A, v - Y).r - texture(B, v).r) * .25, 0., 0., 1.); }`,
  grad: `void main() { o = vec4(texture(B, v).xy - vec2(texture(A, v + X).r - texture(A, v - X).r, texture(A, v + Y).r - texture(A, v - Y).r), 0., 1.); }`,
};

// asp: the hero's width over its height; lite: a coarser grid and fewer pressure passes, for phones and tablets. Returns null where float targets cannot be drawn to (then there is no arrival).
export function makeSmoke(gl, asp, lite) {
  if (!gl.getExtension('EXT_color_buffer_float')) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; };
  const vs = sh(gl.VERTEX_SHADER, VS), P = {};
  for (const k in FS) { const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + FS[k])); gl.linkProgram(p); const u = {}; P[k] = { p, u: (n) => u[n] ??= gl.getUniformLocation(p, n) }; }
  const all = [], tex = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const o = { t, f, w, h }; all.push(o); return o; };
  const pair = (w, h) => ({ a: tex(w, h), b: tex(w, h), swap() { [this.a, this.b] = [this.b, this.a]; } });
  const H = lite ? 96 : 144, W = Math.round(Math.min(3, Math.max(.4, asp)) * H), V = pair(W, H), D = pair(W * 2, H * 2), PR = pair(W, H), DV = tex(W, H), CU = tex(W, H), px = [1 / W, 1 / H];
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const run = (k, to, A, B, un) => { const q = P[k]; gl.useProgram(q.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B ? B.t : null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.t);
    gl.uniform1i(q.u('A'), 0); gl.uniform1i(q.u('B'), 1); gl.uniform2f(q.u('px'), px[0], px[1]);
    for (const n in un) { const x = un[n]; if (x.length === 2) gl.uniform2f(q.u(n), x[0], x[1]); else if (x.length === 3) gl.uniform3f(q.u(n), x[0], x[1], x[2]); else gl.uniform1f(q.u(n), x); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return {
    tex: () => D.a.t,
    // t: seconds since the arrival began. The jet pours for POUR seconds, easing off at the end; speeds are in cells per second.
    step(t, dt) {
      gl.disable(gl.BLEND); dt = Math.min(dt, 1 / 50) || 1 / 60;
      const POUR = 6.5, flow = Math.min(1, t / .5) * Math.min(1, Math.max(0, (POUR - t) / 1.5));
      if (flow > 0) { const sway = Math.sin(t * 2.3) * .004 + Math.sin(t * 5.3) * .003;
        run('splat', V.b, V.a, null, { at: [.5 + sway, .965], val: [sway * 2500, -1.18 * H * flow, 0], rad: .0007, asp }); V.swap();
        run('splat', D.b, D.a, null, { at: [.5 + sway, 1], val: [1.3 * flow, 0, 0], rad: .0005, asp }); D.swap(); }
      run('curl', CU, V.a); run('vort', V.b, V.a, CU, { dt, curl: 14 }); V.swap();
      run('div', DV, V.a); for (let i = 0; i < (lite ? 10 : 18); i++) { run('pres', PR.b, PR.a, DV); PR.swap(); }
      run('grad', V.b, PR.a, V.a); V.swap();
      run('advect', V.b, V.a, V.a, { dt, keep: .997, grow: 0 }); V.swap();
      run('advect', D.b, V.a, D.a, { dt, keep: 1, grow: Math.max(0, t - 3.5) * .8 }); D.swap();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    },
    free() { all.forEach((o) => { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }); for (const k in P) gl.deleteProgram(P[k].p); },
  };
}
