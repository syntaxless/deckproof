/**
 * Spot colour separations: reading the inks out of production files.
 *
 * Screen-printed and spot-colour work arrives as separations, one plate per
 * ink. The ways customers send them (the same ones Apex's uploader accepts):
 *
 *   - PSD/PSB with spot channels (Channels panel > New Spot Channel)
 *   - PSD/PSB with one layer per ink, named after its Pantone colour
 *   - TIFF with spot channels (saved with Spot Colors on)
 *   - PDF/X-4 (or an .ai saved with PDF compatibility) with Separation inks
 *
 * Everything here is pure JS on ArrayBuffers so it runs in tests too. The
 * browser glue (canvases) lives in decode.js.
 */

// ---- Ink names ----------------------------------------------------------------

/**
 * Classify an ink by its name. Naming isn't case-sensitive.
 * "white" / "solid white" is white ink; "black" / "solid black" is Pantone
 * Black C; "PANTONE 186 C" (any spacing, C/U/M suffix) is a Pantone swatch.
 */
export function classifyInk(rawName) {
  const name = String(rawName ?? '').trim();
  const n = name.toLowerCase().replace(/\s+/g, ' ');
  if (/^(solid )?white( ink)?$/.test(n)) return { name, kind: 'white', pantone: null, label: 'White ink' };
  if (/^(solid )?black$/.test(n)) return { name, kind: 'pantone', pantone: 'PANTONE Black C', label: 'PANTONE Black C' };
  if (/^(cyan|magenta|yellow|black|process (cyan|magenta|yellow|black))$/.test(n)) return { name, kind: 'process', pantone: null, label: name };
  const m = n.match(/^pantone\s*\+?\s*(.+?)\s*(c|u|m|cp|up|tcx|tpx)?$/i);
  if (m) {
    // "186" stays "186"; words keep a capital first letter ("Black", "Warm Red").
    const code = m[1].trim().replace(/\s+/g, ' ').replace(/\b([a-z])([a-z]*)/gi, (w, a, b) => a.toUpperCase() + b.toLowerCase());
    const suffix = (m[2] || '').toUpperCase();
    const coated = suffix === 'C' || suffix === 'CP';
    return {
      name,
      kind: 'pantone',
      pantone: `PANTONE ${code}${suffix ? ` ${suffix}` : ''}`,
      label: `PANTONE ${code}${suffix ? ` ${suffix}` : ''}`,
      coated,
      suffix,
    };
  }
  return { name, kind: 'unknown', pantone: null, label: name || '(unnamed)' };
}

// ---- Photoshop image resources (PSD and TIFF tag 34377) ------------------------

/** Parse an 8BIM image-resource block into { id: Uint8Array }. */
export function parseImageResources(bytes) {
  const out = {};
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  while (o + 12 <= bytes.byteLength) {
    const sig = String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (sig !== '8BIM' && sig !== 'MeSa' && sig !== 'AgHg' && sig !== 'PHUT' && sig !== 'DCSR') break;
    const id = v.getUint16(o + 4);
    let p = o + 6;
    const nameLen = bytes[p];
    p += 1 + nameLen;
    if ((1 + nameLen) % 2) p++; // pad name to even
    const size = v.getUint32(p);
    p += 4;
    out[id] = bytes.subarray(p, p + size);
    o = p + size + (size % 2);
  }
  return out;
}

/** Channel names: 1045 (Unicode) wins over 1006 (Pascal). */
export function channelNames(res) {
  if (res[1045]) {
    const b = res[1045];
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const names = [];
    let o = 0;
    while (o + 4 <= b.byteLength) {
      const len = v.getUint32(o);
      o += 4;
      let s = '';
      for (let i = 0; i < len && o + 1 < b.byteLength; i++, o += 2) {
        const c = v.getUint16(o);
        if (c) s += String.fromCharCode(c);
      }
      names.push(s);
    }
    if (names.length) return names;
  }
  if (res[1006]) {
    const b = res[1006];
    const names = [];
    let o = 0;
    while (o < b.byteLength) {
      const len = b[o];
      names.push(String.fromCharCode(...b.subarray(o + 1, o + 1 + len)));
      o += 1 + len;
    }
    return names;
  }
  return [];
}

/**
 * Display info for each extra channel (1077, or older 1007): its display
 * colour, solidity and kind (alpha or spot).
 */
export function channelDisplayInfo(res) {
  const out = [];
  const read = (b, start, stride) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let o = start; o + 13 <= b.byteLength; o += stride) {
      const space = v.getUint16(o);
      const comps = [v.getUint16(o + 2), v.getUint16(o + 4), v.getUint16(o + 6), v.getUint16(o + 8)];
      const opacity = v.getUint16(o + 10);
      const kind = b[o + 12];
      out.push({ rgb: colorToRgb(space, comps), opacity: Math.min(100, opacity) / 100, kind: kind === 2 ? 'spot' : 'alpha', space });
    }
  };
  if (res[1077]) read(res[1077], 4, 13);
  else if (res[1007]) read(res[1007], 0, 14);
  return out;
}

/** Photoshop colour structure to sRGB [r, g, b]. */
export function colorToRgb(space, c) {
  const clamp = (x) => Math.max(0, Math.min(255, Math.round(x)));
  switch (space) {
    case 0: return [c[0] >> 8, c[1] >> 8, c[2] >> 8]; // RGB
    case 1: { // HSB
      const h = (c[0] / 65535) * 360, s = c[1] / 65535, b = c[2] / 65535;
      const k = (n) => (n + h / 60) % 6;
      const f = (n) => b - b * s * Math.max(0, Math.min(k(n), 4 - k(n), 1));
      return [clamp(f(5) * 255), clamp(f(3) * 255), clamp(f(1) * 255)];
    }
    case 2: { // CMYK, stored as 65535 - ink
      const [C, M, Y, K] = c.map((x) => 1 - x / 65535);
      return [clamp(255 * (1 - C) * (1 - K)), clamp(255 * (1 - M) * (1 - K)), clamp(255 * (1 - Y) * (1 - K))];
    }
    case 7: { // Lab: L 0..10000, a/b signed -12800..12700
      const s16 = (x) => (x > 32767 ? x - 65536 : x);
      return labToRgb(c[0] / 100, s16(c[1]) / 100, s16(c[2]) / 100);
    }
    case 8: { const g = clamp(255 - (c[0] / 10000) * 255); return [g, g, g]; } // grayscale, 0 = white
    default: return [128, 128, 128];
  }
}

export function labToRgb(L, a, b) {
  let y = (L + 16) / 116, x = a / 500 + y, z = y - b / 200;
  const f = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  x = 0.95047 * f(x); y = f(y); z = 1.08883 * f(z);
  let r = x * 3.2406 + y * -1.5372 + z * -0.4986;
  let g = x * -0.9689 + y * 1.8758 + z * 0.0415;
  let bl = x * 0.0557 + y * -0.204 + z * 1.057;
  const gam = (u) => (u > 0.0031308 ? 1.055 * u ** (1 / 2.4) - 0.055 : 12.92 * u);
  return [r, g, bl].map((u) => Math.max(0, Math.min(255, Math.round(gam(u) * 255))));
}

/** ResolutionInfo (1005): horizontal pixels per inch. */
export function resolutionDpi(res) {
  const b = res[1005];
  if (!b || b.byteLength < 16) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const h = v.getUint32(0) / 65536;
  const unit = v.getUint16(4); // 1 = ppi, 2 = ppcm
  return Math.round(unit === 2 ? h * 2.54 : h);
}

// ---- PSD / PSB composite and channels -----------------------------------------------

const BASE_CHANNELS = { 0: 1, 1: 1, 2: 1, 3: 3, 4: 4, 7: 0, 8: 1, 9: 3 };
const MODE_NAMES = { 0: 'bitmap', 1: 'gray', 2: 'indexed', 3: 'rgb', 4: 'cmyk', 7: 'multichannel', 8: 'duotone', 9: 'lab' };

/**
 * Read a PSD or PSB file's header, image resources and merged (composite)
 * image, one 8-bit plane per channel. Layers are left to ag-psd.
 * Returns { width, height, depth, mode, modeName, psb, resources, planes,
 *           baseCount, extra: [{ name, plane, display, isAlpha }], dpi }.
 */
export function parsePsd(buffer) {
  const bytes = new Uint8Array(buffer);
  const v = new DataView(buffer);
  if (v.getUint32(0) !== 0x38425053) throw new Error('Not a Photoshop file.');
  const version = v.getUint16(4);
  const psb = version === 2;
  const channels = v.getUint16(12);
  const height = v.getUint32(14);
  const width = v.getUint32(18);
  const depth = v.getUint16(22);
  const mode = v.getUint16(24);
  let o = 26;
  o += 4 + v.getUint32(o); // colour mode data
  const resLen = v.getUint32(o);
  const resources = parseImageResources(bytes.subarray(o + 4, o + 4 + resLen));
  o += 4 + resLen;
  const lmLen = psb ? Number(v.getBigUint64(o)) : v.getUint32(o);
  o += (psb ? 8 : 4) + lmLen;

  const compression = v.getUint16(o);
  o += 2;
  const bpc = depth === 16 ? 2 : depth === 32 ? 4 : 1;
  const rowBytes = depth === 1 ? Math.ceil(width / 8) : width * bpc;
  const planes = [];
  const toPlane = (src) => {
    const p = new Uint8Array(width * height);
    if (depth === 8) p.set(src.subarray(0, p.length));
    else if (depth === 16) for (let i = 0; i < p.length; i++) p[i] = src[i * 2];
    else if (depth === 32) {
      const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
      for (let i = 0; i < p.length; i++) p[i] = Math.max(0, Math.min(255, Math.round(dv.getFloat32(i * 4) * 255)));
    } else if (depth === 1) {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) p[y * width + x] = (src[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 0 : 255;
    }
    return p;
  };
  if (compression === 0) {
    for (let c = 0; c < channels; c++) {
      planes.push(toPlane(bytes.subarray(o, o + rowBytes * height)));
      o += rowBytes * height;
    }
  } else if (compression === 1) {
    const countSize = psb ? 4 : 2;
    const counts = [];
    for (let i = 0; i < channels * height; i++) counts.push(psb ? v.getUint32(o + i * 4) : v.getUint16(o + i * 2));
    o += channels * height * countSize;
    let row = 0;
    for (let c = 0; c < channels; c++) {
      const raw = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++, row++) {
        unpackBits(bytes, o, counts[row], raw, y * rowBytes, rowBytes);
        o += counts[row];
      }
      planes.push(toPlane(raw));
    }
  } else {
    throw new Error('This Photoshop file uses ZIP compression for its merged image. Save it again with Maximize Compatibility on.');
  }

  const baseCount = BASE_CHANNELS[mode] ?? 3;
  const names = channelNames(resources);
  const display = channelDisplayInfo(resources);
  const extraCount = channels - baseCount;
  // If there are more extra channels than named ones, the first is the
  // document's transparency.
  const transparency = extraCount > names.length;
  const extra = [];
  for (let i = 0; i < extraCount; i++) {
    const plane = planes[baseCount + i];
    if (transparency && i === 0) { extra.push({ name: 'Transparency', plane, isAlpha: true, transparency: true }); continue; }
    const k = i - (transparency ? 1 : 0);
    const d = display[k];
    extra.push({ name: names[k] ?? `Channel ${i + 1}`, plane, display: d, isAlpha: d ? d.kind === 'alpha' : false });
  }
  return { width, height, depth, mode, modeName: MODE_NAMES[mode] ?? 'unknown', psb, resources, planes, baseCount, extra, dpi: resolutionDpi(resources), compression };
}

/** PackBits decoder used by PSD and TIFF. */
export function unpackBits(src, start, len, dst, dstStart, dstLen) {
  let i = start;
  const end = start + len;
  let j = dstStart;
  const dEnd = dstStart + dstLen;
  while (i < end && j < dEnd) {
    let n = src[i++];
    if (n > 127) n -= 256;
    if (n >= 0) {
      for (let k = 0; k <= n && j < dEnd; k++) dst[j++] = src[i++];
    } else if (n !== -128) {
      const b = src[i++];
      for (let k = 0; k < 1 - n && j < dEnd; k++) dst[j++] = b;
    }
  }
}

/**
 * Turn a parsed PSD's merged image into RGBA, with spot channels overprinted
 * in their display colours (the merged image alone doesn't include them).
 */
export function psdToRgba(psd) {
  const { width, height, planes, mode, extra } = psd;
  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);
  const P = planes;
  for (let i = 0; i < n; i++) {
    let r, g, b;
    if (mode === 3) { r = P[0][i]; g = P[1][i]; b = P[2][i]; }
    else if (mode === 4) {
      // PSD stores CMYK inverted: 255 = no ink.
      const C = 1 - P[0][i] / 255, M = 1 - P[1][i] / 255, Y = 1 - P[2][i] / 255, K = 1 - P[3][i] / 255;
      r = 255 * (1 - C) * (1 - K); g = 255 * (1 - M) * (1 - K); b = 255 * (1 - Y) * (1 - K);
    } else if (mode === 9) {
      [r, g, b] = labToRgb((P[0][i] / 255) * 100, P[1][i] - 128, P[2][i] - 128);
    } else if (mode === 7) { r = g = b = 255; }
    else { r = g = b = P[0]?.[i] ?? 255; }
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 255;
  }
  overprintSpots(out, extra.filter((e) => !e.isAlpha && !e.transparency).map((e) => ({ name: e.name, plane: e.plane, rgb: e.display?.rgb ?? guessInkRgb(e.name), solidity: e.display?.opacity ?? 1, inverted: true })));
  const alpha = extra.find((e) => e.transparency);
  if (alpha) for (let i = 0; i < n; i++) out[i * 4 + 3] = alpha.plane[i];
  return out;
}

/**
 * Lay spot inks over an RGBA buffer. inverted: plane value 0 = full ink
 * (Photoshop's convention for spot channels in PSD files).
 */
export function overprintSpots(rgba, inks) {
  // White ink is an underlay: lay it first so colours print over it.
  const ordered = [...inks].sort((a, b) => (isWhite(b) ? 1 : 0) - (isWhite(a) ? 1 : 0));
  for (const ink of ordered) {
    const [ir, ig, ib] = ink.rgb;
    const s = ink.solidity ?? 1;
    const p = ink.plane;
    for (let i = 0; i < p.length; i++) {
      const a = (ink.inverted ? 255 - p[i] : p[i]) / 255 * s;
      if (a <= 0) continue;
      const j = i * 4;
      rgba[j] = rgba[j] * (1 - a) + ir * a;
      rgba[j + 1] = rgba[j + 1] * (1 - a) + ig * a;
      rgba[j + 2] = rgba[j + 2] * (1 - a) + ib * a;
    }
  }
}

const isWhite = (ink) => (ink.name ? classifyInk(ink.name).kind === 'white' : ink.rgb?.every((v) => v >= 250));

/** Share of pixels carrying at least ~5% ink. */
export function inkCoverage(plane, inverted = true, step = 7) {
  let on = 0, total = 0;
  for (let i = 0; i < plane.length; i += step) {
    const a = inverted ? 255 - plane[i] : plane[i];
    if (a > 12) on++;
    total++;
  }
  return total ? on / total : 0;
}

/** A rough preview colour when a file gives none. */
export function guessInkRgb(name) {
  const c = classifyInk(name);
  if (c.kind === 'white') return [255, 255, 255];
  if (/black/i.test(name)) return [30, 30, 30];
  return [120, 120, 120];
}

// ---- Ink list and problems --------------------------------------------------------

/**
 * Build the summary the review uses.
 * inks: [{ name, coverage (0..1 or null), rgb, source }]
 */
export function summarizeInks(source, inks) {
  const list = inks.map((ink) => ({ ...classifyInk(ink.name), coverage: ink.coverage ?? null, rgb: ink.rgb ?? guessInkRgb(ink.name), source: ink.source ?? source }));
  // White ink first (it's the underlay), then the colours in file order.
  list.sort((a, b) => (b.kind === 'white') - (a.kind === 'white'));
  return {
    source, // 'psd-channels' | 'psd-layers' | 'tiff-channels' | 'pdf'
    inks: list,
    colorInks: list.filter((i) => i.kind !== 'white' && !(i.coverage !== null && i.coverage === 0)),
    white: list.some((i) => i.kind === 'white'),
  };
}
