/**
 * Pure image metrics used by the preflight. Every function takes a plain
 * image object {width, height, data} where data is RGBA bytes, so they run
 * the same in the browser and in Node tests.
 */

export function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function lumaArray(img) {
  const { width, height, data } = img;
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = luminance(data[p], data[p + 1], data[p + 2]);
  }
  return out;
}

/** Share of fully transparent and partially transparent pixels. */
export function alphaStats(img) {
  const { data } = img;
  let transparent = 0;
  let partial = 0;
  const n = data.length / 4;
  for (let p = 3; p < data.length; p += 4) {
    const a = data[p];
    if (a < 10) transparent++;
    else if (a < 245) partial++;
  }
  return { transparentShare: transparent / n, partialShare: partial / n, hasAlpha: transparent + partial > 0 };
}

/**
 * Dominant palette: the fewest colour clusters that cover `coverage` of the
 * opaque pixels. Returns clusters sorted by share.
 */
export function palette(img, tolerance = 28, coverage = 0.985) {
  const { data } = img;
  const bins = new Map();
  let opaque = 0;
  for (let p = 0; p < data.length; p += 4) {
    if (data[p + 3] < 128) continue;
    opaque++;
    const key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  const sorted = [...bins.entries()].sort((a, b) => b[1] - a[1]);
  const clusters = [];
  const tol2 = tolerance * tolerance;
  for (const [key, count] of sorted) {
    const r = ((key >> 10) & 31) * 8 + 4;
    const g = ((key >> 5) & 31) * 8 + 4;
    const b = (key & 31) * 8 + 4;
    let best = null;
    let bestD = Infinity;
    for (const c of clusters) {
      const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best && bestD <= tol2) best.count += count;
    else if (clusters.length < 512) clusters.push({ r, g, b, count });
    else if (best) best.count += count;
  }
  clusters.sort((a, b) => b.count - a.count);
  let acc = 0;
  let needed = 0;
  for (const c of clusters) {
    if (opaque === 0 || acc / opaque >= coverage) break;
    acc += c.count;
    needed++;
  }
  return {
    count: needed,
    colors: clusters.slice(0, Math.min(needed, 12)).map((c) => ({
      rgb: [c.r, c.g, c.b],
      hex: '#' + [c.r, c.g, c.b].map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join(''),
      share: opaque ? c.count / opaque : 0,
    })),
    opaquePixels: opaque,
  };
}

/**
 * Share of opaque pixels that sit in smooth tonal ramps (gradients, fades,
 * shading, photos). For each sampled pixel we look `k` pixels either side:
 * a ramp keeps changing in the same direction on both sides, without a hard
 * edge right at the pixel. Flat fills and hard-edged shapes score near 0.
 */
export function gradientShare(img, _luma, k = 6) {
  // Work on a box-averaged thumbnail about 400 px tall: this averages out
  // JPEG noise and makes deck-length fades steep enough to measure.
  const f = Math.max(1, Math.floor(Math.max(img.width, img.height) / 400));
  const width = Math.floor(img.width / f);
  const height = Math.floor(img.height / f);
  const px = new Float32Array(width * height * 3);
  const alpha = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let yy = 0; yy < f; yy++) {
        for (let xx = 0; xx < f; xx++) {
          const p = ((y * f + yy) * img.width + x * f + xx) * 4;
          r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; a += img.data[p + 3];
        }
      }
      const n = f * f, i = y * width + x;
      px[i * 3] = r / n; px[i * 3 + 1] = g / n; px[i * 3 + 2] = b / n;
      alpha[i] = a / n;
    }
  }
  const isRamp = (i, step) => {
    let best = 0, d1 = 0, d2 = 0, local = 0;
    for (let ch = 0; ch < 3; ch++) {
      const a = px[(i - k * step) * 3 + ch];
      const c = px[i * 3 + ch];
      const b = px[(i + k * step) * 3 + ch];
      local = Math.max(local, Math.abs(px[(i + step) * 3 + ch] - px[(i - step) * 3 + ch]));
      if (Math.abs(b - a) > best) { best = Math.abs(b - a); d1 = c - a; d2 = b - c; }
    }
    return best <= 90 && local <= 12 && Math.abs(d1) >= 1.5 && Math.abs(d2) >= 1.5 && Math.sign(d1) === Math.sign(d2);
  };
  let ramp = 0, counted = 0;
  for (let y = k; y < height - k; y++) {
    for (let x = k; x < width - k; x++) {
      const i = y * width + x;
      if (alpha[i] < 128) continue;
      counted++;
      if (isRamp(i, 1) || isRamp(i, width)) ramp++;
    }
  }
  return counted ? ramp / counted : 0;
}

/**
 * Edge sharpness at native resolution: sum of squared 1-px steps over sum of
 * squared half 2-px steps, measured only across real edges. Crisp edges give
 * about 2, edges spread by enlarging the image give 1.2-1.35.
 * Returns null when there are not enough edges to judge.
 */
export function sharpness(img, luma = lumaArray(img)) {
  const { width, height } = img;
  let s1 = 0;
  let s2 = 0;
  let edges = 0;
  // Scan across edges in both directions. Only count edges that cross the
  // scan line squarely (an oblique edge looks soft even when it is crisp).
  const scan = (i, step, ortho) => {
    const span = Math.abs(luma[i + 2 * step] - luma[i - step]);
    if (span < 40) return;
    const across = Math.abs(luma[i + ortho] - luma[i - ortho]) + Math.abs(luma[i + step + ortho] - luma[i + step - ortho]);
    if (across > span * 0.3) return;
    edges++;
    const d1 = luma[i + step] - luma[i];
    const d2 = (luma[i + step] - luma[i - step]) / 2;
    s1 += d1 * d1;
    s2 += d2 * d2;
  };
  for (let y = 2; y < height - 3; y++) {
    for (let x = 2; x < width - 3; x++) {
      const i = y * width + x;
      scan(i, 1, width);
      scan(i, width, 1);
    }
  }
  if (edges < 200 || s2 === 0) return null;
  return s1 / s2;
}

// ---- Colour gamut estimate ----------------------------------------------

function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab(r, g, b) {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(X);
  const fy = f(Y);
  const fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// Rough maximum chroma of coated CMYK (FOGRA39/GRACoL-like) by Lab hue angle.
// This is an estimate for flagging, not a colour-managed proof.
const CMYK_MAX_CHROMA = [
  [0, 78], [30, 82], [60, 86], [90, 94], [120, 84], [150, 70], [180, 52],
  [210, 50], [240, 56], [270, 60], [300, 64], [330, 74], [360, 78],
];

export function cmykMaxChroma(hueDeg) {
  for (let i = 1; i < CMYK_MAX_CHROMA.length; i++) {
    const [h1, c1] = CMYK_MAX_CHROMA[i - 1];
    const [h2, c2] = CMYK_MAX_CHROMA[i];
    if (hueDeg <= h2) return c1 + ((hueDeg - h1) / (h2 - h1)) * (c2 - c1);
  }
  return 78;
}

/** Share of opaque pixels that are likely outside the printable CMYK gamut. */
export function outOfGamutShare(img, step = 1) {
  const { data } = img;
  let out = 0;
  let n = 0;
  const cache = new Map();
  for (let p = 0; p < data.length; p += 4 * step) {
    if (data[p + 3] < 128) continue;
    n++;
    const key = ((data[p] >> 2) << 12) | ((data[p + 1] >> 2) << 6) | (data[p + 2] >> 2);
    let flag = cache.get(key);
    if (flag === undefined) {
      const [, a, b] = rgbToLab(data[p], data[p + 1], data[p + 2]);
      const chroma = Math.hypot(a, b);
      const hue = (Math.atan2(b, a) * 180) / Math.PI;
      flag = chroma > cmykMaxChroma(hue < 0 ? hue + 360 : hue) * 1.05;
      cache.set(key, flag);
    }
    if (flag) out++;
  }
  return n ? out / n : 0;
}

/**
 * Bounding box of the "content": pixels that are opaque and differ from the
 * background colour (taken from the image border). Normalised 0-1 coords.
 */
export function contentBounds(img, tolerance = 30) {
  const { width, height, data } = img;
  const border = [];
  for (let x = 0; x < width; x += Math.max(1, (width / 40) | 0)) {
    border.push((0 * width + x) * 4, ((height - 1) * width + x) * 4);
  }
  for (let y = 0; y < height; y += Math.max(1, (height / 40) | 0)) {
    border.push((y * width) * 4, (y * width + width - 1) * 4);
  }
  const counts = new Map();
  for (const p of border) {
    const key = data[p + 3] < 128 ? 'T' : `${data[p] >> 4},${data[p + 1] >> 4},${data[p + 2] >> 4}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [bgKey, bgCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const uniformBorder = bgCount / border.length > 0.8;
  if (!uniformBorder) return { x0: 0, y0: 0, x1: 1, y1: 1, background: null };
  let bg = null;
  if (bgKey !== 'T') bg = bgKey.split(',').map((v) => Number(v) * 16 + 8);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  const tol2 = tolerance * tolerance;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      if (data[p + 3] < 128) continue;
      if (bg && (data[p] - bg[0]) ** 2 + (data[p + 1] - bg[1]) ** 2 + (data[p + 2] - bg[2]) ** 2 <= tol2) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { x0: 0, y0: 0, x1: 0, y1: 0, background: bg ?? 'transparent', empty: true };
  return { x0: x0 / width, y0: y0 / height, x1: (x1 + 1) / width, y1: (y1 + 1) / height, background: bg ?? 'transparent' };
}

/** Sobel gradient magnitude per pixel (luminance). */
export function edgeMagnitude(img, luma = lumaArray(img)) {
  const { width, height } = img;
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        luma[i - width + 1] + 2 * luma[i + 1] + luma[i + width + 1] -
        luma[i - width - 1] - 2 * luma[i - 1] - luma[i + width - 1];
      const gy =
        luma[i + width - 1] + 2 * luma[i + width] + luma[i + width + 1] -
        luma[i - width - 1] - 2 * luma[i - width] - luma[i - width + 1];
      out[i] = Math.hypot(gx, gy) / 4;
    }
  }
  return out;
}
