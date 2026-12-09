// Real liquid glass for the header pill and the cookie banner: `backdrop-filter: url(#…)` runs an SVG
// feDisplacementMap over the LIVE page behind them, so the glass bends whatever is actually there (WebGL can't read page pixels).
// The displacement map is a lens: zero in the middle, strong in the rim, pointing the way Snell's law bends a
// ray entering a convex bevel (same squircle profile as the liquid-glass skill). Three copies at slightly
// different strengths, one per colour channel, give the red/blue fringe.
//
// shortcut: Chromium only. Safari and Firefox can't run SVG filters inside backdrop-filter (WebKit 245510,
// Mozilla 1972363), so they keep the CSS frosted glass. Upgrade: a page-snapshot WebGL lens (liquidGL) if
// those browsers matter more than a live, always-correct backdrop.

const SVG = 'http://www.w3.org/2000/svg';
const MAX = 60;          // css px: strongest sideways shift the map can encode
const DISPERSION = 0.05; // red shifts 5% more, blue 5% less

export const supportsLiquidBackdrop = () =>
  /Chrome\//.test(navigator.userAgent) &&   // every Chromium; Safari and iOS browsers don't say "Chrome/"
  !matchMedia('(prefers-reduced-transparency: reduce)').matches &&
  !matchMedia('(forced-colors: active)').matches;

// Snell refraction at a convex squircle bevel -> sideways shift (px) per unit of outward normal.
function bend(t: number): number {
  const u = 1 - t, k = Math.max(1 - u ** 4, 1e-3);
  const slope = Math.min(u ** 3 * k ** -0.75, 7);
  const len = Math.hypot(slope, 1), nxy = slope / len, nz = 1 / len;   // N = (n2·slope, 1) normalised
  const eta = 1 / 1.5, kk = 1 - eta * eta * (1 - nz * nz);
  const f = eta * nz - Math.sqrt(Math.max(kk, 0));                      // R.xy = f · N.xy, pointing inward
  const rz = eta * -1 + f * nz;                                         // R.z, for the perspective divide
  return (f * nxy) / Math.max(-rz, 0.3) * (16 + 34 * k ** 0.25);
}

// Two images the filter reads. map: R = x shift, G = y shift, 128 = no shift. rim: alpha 1 on the bevel, 0 inside,
// so the rim stays sharp and bent while the middle is softened enough for the text on top to stay readable.
function lensMap(w: number, h: number, radius: number, rimDepth: number): { map: string; rim: string } {
  const c = document.createElement('canvas'), c2 = document.createElement('canvas');
  c.width = c2.width = w; c.height = c2.height = h;
  const ctx = c.getContext('2d')!, ctx2 = c2.getContext('2d')!;
  const img = ctx.createImageData(w, h), px = img.data, img2 = ctx2.createImageData(w, h);
  const hx = w / 2, hy = h / 2, r = Math.min(radius, hx, hy), bevel = Math.min(rimDepth, hx, hy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - hx, dy = y + 0.5 - hy;
      const qx = Math.abs(dx) - hx + r, qy = Math.abs(dy) - hy + r;
      const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
      let depth: number, nx: number, ny: number;                         // depth inside the edge, outward normal
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); depth = r - l; nx = (qx / l) * sx; ny = (qy / l) * sy; }
      else if (qx > qy) { depth = -qx + r; nx = sx; ny = 0; }
      else { depth = -qy + r; nx = 0; ny = sy; }
      const m = depth >= bevel ? 0 : bend(Math.max(depth, 0) / bevel);
      const o = (y * w + x) * 4;
      px[o] = 128 + Math.max(-1, Math.min(1, (nx * m) / MAX)) * 127;
      px[o + 1] = 128 + Math.max(-1, Math.min(1, (ny * m) / MAX)) * 127;
      px[o + 2] = 128; px[o + 3] = 255;
      const t = Math.max(0, Math.min(1, depth / bevel));
      img2.data[o + 3] = Math.round(255 * (1 - t * t * (3 - 2 * t)));
    }
  }
  ctx.putImageData(img, 0, 0); ctx2.putImageData(img2, 0, 0);
  return { map: c.toDataURL(), rim: c2.toDataURL() };
}

function channel(id: string, scale: number, matrix: string): string {
  return `<feDisplacementMap in="SourceGraphic" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="d${id}"/>` +
    `<feColorMatrix in="d${id}" type="matrix" values="${matrix}" result="c${id}"/>`;
}

/** Build filter #id for one element and keep it sized to it. bevel: how deep the rim bends; blur: softening of the middle (css px). */
export function liquidLens(el: HTMLElement, id: string, bevel: number, blur: number, strength = 1, flag = el): () => void {
  if (!supportsLiquidBackdrop()) return () => {};
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;pointer-events:none';
  document.body.appendChild(svg);

  let last = '';
  const paint = () => {
    const w = el.offsetWidth, h = el.offsetHeight;
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const key = `${w}x${h}/${radius}`;
    if (!w || !h || key === last) return;
    last = key;
    const S = MAX * 2 * strength, { map, rim } = lensMap(w, h, radius, bevel);
    svg.innerHTML =
      `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
      `<feImage href="${map}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
      `<feImage href="${rim}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="rim"/>` +
      `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="soft"/>` +
      channel('r', S * (1 + DISPERSION), '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0') +
      channel('g', S, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0') +
      channel('b', S * (1 - DISPERSION), '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0') +
      '<feBlend in="cr" in2="cg" mode="screen" result="rg"/><feBlend in="rg" in2="cb" mode="screen" result="lens"/>' +
      '<feComposite in="lens" in2="rim" operator="in" result="edge"/><feComposite in="soft" in2="rim" operator="out" result="mid"/>' +
      '<feComposite in="edge" in2="mid" operator="over"/></filter>';
    flag.setAttribute('data-real-glass', '');
  };

  const ro = new ResizeObserver(paint);
  ro.observe(el);
  paint();
  return () => { ro.disconnect(); svg.remove(); flag.removeAttribute('data-real-glass'); };
}

/** The cookie banner: `.nc-cc` is built the first time the banner shows. */
export function liquidBackdrop(host: HTMLElement): () => void {
  let banner: HTMLElement | null = null, stop = () => {};
  const find = () => {
    const next = host.querySelector<HTMLElement>('.nc-cc');
    if (next === banner) return;
    stop(); banner = next;
    stop = banner ? liquidLens(banner, 'nc-glass', 30, 3, 1, host) : () => {};
  };
  const mo = new MutationObserver(find);
  mo.observe(host, { childList: true, subtree: true });
  find();
  return () => { mo.disconnect(); stop(); };
}
