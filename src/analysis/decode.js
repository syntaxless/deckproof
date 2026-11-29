/**
 * Browser-side file decoding: turns an uploaded File into the pieces the
 * preflight and the renderer need.
 */
import * as UTIF from 'utif2';
import { luminance } from './metrics.js';
import { decodePsd, decodePdf, tiffSpots } from './decodeProduction.js';

const MAX_ANALYSIS_PIXELS = 1_600_000;
const MAX_TEXTURE = 4096;

/** Read header metadata (colour space, embedded dpi, size) without decoding pixels. */
export function parseImageMeta(buffer, mime) {
  const v = new DataView(buffer);
  const meta = { colorSpace: 'unknown', embeddedDpi: null, pixelWidth: 0, pixelHeight: 0 };
  if (mime === 'image/jpeg') {
    let o = 2;
    let adobe = false;
    while (o + 4 < v.byteLength) {
      if (v.getUint8(o) !== 0xff) { o++; continue; }
      const marker = v.getUint8(o + 1);
      const len = v.getUint16(o + 2);
      if (marker === 0xe0 && v.getUint32(o + 4) === 0x4a464946) {
        const units = v.getUint8(o + 11);
        const xd = v.getUint16(o + 12);
        if (units === 1) meta.embeddedDpi = xd;
        if (units === 2) meta.embeddedDpi = Math.round(xd * 2.54);
      }
      if (marker === 0xee) adobe = true;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        meta.pixelHeight = v.getUint16(o + 5);
        meta.pixelWidth = v.getUint16(o + 7);
        const comps = v.getUint8(o + 9);
        meta.colorSpace = comps === 4 ? 'cmyk' : comps === 1 ? 'gray' : 'rgb';
        break;
      }
      o += 2 + len;
    }
    meta.adobe = adobe;
  } else if (mime === 'image/png') {
    meta.pixelWidth = v.getUint32(16);
    meta.pixelHeight = v.getUint32(20);
    const ct = v.getUint8(25);
    meta.colorSpace = ct === 0 || ct === 4 ? 'gray' : 'rgb';
    let o = 8;
    while (o + 8 < v.byteLength) {
      const len = v.getUint32(o);
      const type = v.getUint32(o + 4);
      if (type === 0x70485973 /* pHYs */ && v.getUint8(o + 16) === 1) {
        meta.embeddedDpi = Math.round(v.getUint32(o + 8) * 0.0254);
      }
      if (type === 0x49444154 /* IDAT */) break;
      o += 12 + len;
    }
  }
  return meta;
}

/** Decode an uploaded file. Returns { meta, source, analysis, native, nativeCrop }. */
export async function decodeArtwork(file) {
  const buffer = await file.arrayBuffer();
  const mime = guessMime(file.name) || file.type;
  const meta = { fileName: file.name, mime, bytes: file.size, ...parseImageMeta(buffer, mime) };

  let source; // a canvas or ImageBitmap at native resolution
  if (mime === 'image/tiff') {
    const ifds = UTIF.decode(buffer);
    const ifd = ifds[0];
    UTIF.decodeImage(buffer, ifd);
    const rgba = UTIF.toRGBA8(ifd);
    try { tiffSpots(ifd, rgba, meta); } catch (err) { console.warn('Spot channel read failed', err); }
    meta.pixelWidth = ifd.width;
    meta.pixelHeight = ifd.height;
    const photometric = ifd.t262?.[0];
    meta.colorSpace = photometric === 5 ? 'cmyk' : photometric <= 1 ? 'gray' : 'rgb';
    meta.format = 'TIFF';
    const res = ifd.t282?.[0];
    if (res) meta.embeddedDpi = Math.round(Array.isArray(res) ? res[0] / (res[1] || 1) : res);
    const c = document.createElement('canvas');
    c.width = ifd.width;
    c.height = ifd.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer), ifd.width, ifd.height), 0, 0);
    source = c;
  } else if (mime === 'image/vnd.adobe.photoshop') {
    source = await decodePsd(buffer, meta);
  } else if (mime === 'application/pdf' || mime === 'application/postscript' || mime === 'application/illustrator') {
    source = await decodePdf(buffer, meta);
  } else if (mime === 'image/svg+xml') {
    // Vector: rasterize at 300 dpi for a 34" tall canvas.
    const url = URL.createObjectURL(new Blob([buffer], { type: mime }));
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const aspect = (img.naturalWidth || 9) / (img.naturalHeight || 34);
    const c = document.createElement('canvas');
    c.height = 34 * 300;
    c.width = Math.round(c.height * aspect);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    meta.pixelWidth = c.width;
    meta.pixelHeight = c.height;
    meta.colorSpace = 'rgb';
    meta.vector = true;
    source = c;
  } else {
    source = await createImageBitmap(new Blob([buffer], { type: mime }));
    meta.pixelWidth = source.width;
    meta.pixelHeight = source.height;
  }
  return buildViews(meta, source);
}

/** Build the analysis copy, native sampler and sharpness crop from a source image. */
export function buildViews(meta, source) {
  const w = source.width;
  const h = source.height;
  const k = Math.min(1, Math.sqrt(MAX_ANALYSIS_PIXELS / (w * h)));
  const aw = Math.max(1, Math.round(w * k));
  const ah = Math.max(1, Math.round(h * k));
  const ac = document.createElement('canvas');
  ac.width = aw;
  ac.height = ah;
  const actx = ac.getContext('2d', { willReadFrequently: true });
  actx.imageSmoothingQuality = 'high';
  actx.drawImage(source, 0, 0, aw, ah);
  const analysis = actx.getImageData(0, 0, aw, ah);

  // Native-resolution sampler built from tiles fetched on demand.
  const nc = document.createElement('canvas');
  nc.width = w;
  nc.height = h;
  const nctx = nc.getContext('2d', { willReadFrequently: true });
  nctx.drawImage(source, 0, 0);
  const TILE = 256;
  const tiles = new Map();
  const native = {
    width: w,
    height: h,
    luma(x, y) {
      const xi = Math.min(w - 1, Math.max(0, Math.round(x)));
      const yi = Math.min(h - 1, Math.max(0, Math.round(y)));
      const tx = (xi / TILE) | 0, ty = (yi / TILE) | 0;
      const key = ty * 100000 + tx;
      let tile = tiles.get(key);
      if (!tile) {
        tile = nctx.getImageData(tx * TILE, ty * TILE, Math.min(TILE, w - tx * TILE), Math.min(TILE, h - ty * TILE));
        tiles.set(key, tile);
      }
      const p = ((yi - ty * TILE) * tile.width + (xi - tx * TILE)) * 4;
      return luminance(tile.data[p], tile.data[p + 1], tile.data[p + 2]);
    },
  };
  const cw = Math.min(w, 600);
  const ch = Math.min(h, 600);
  const nativeCrop = nctx.getImageData(((w - cw) / 2) | 0, ((h - ch) / 2) | 0, cw, ch);

  // Texture-size copy for the renderer.
  const tk = Math.min(1, MAX_TEXTURE / Math.max(w, h));
  const tc = document.createElement('canvas');
  tc.width = Math.round(w * tk);
  tc.height = Math.round(h * tk);
  const tctx = tc.getContext('2d');
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(source, 0, 0, tc.width, tc.height);

  return { meta, source, analysis, native, nativeCrop, texture: tc };
}

/** Rotate a decoded artwork 90 degrees clockwise and rebuild its views. */
export function rotateArtwork(decoded) {
  const { source, meta } = decoded;
  const c = document.createElement('canvas');
  c.width = source.height;
  c.height = source.width;
  const ctx = c.getContext('2d');
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return buildViews({ ...meta, pixelWidth: c.width, pixelHeight: c.height }, c);
}

export function guessMime(name) {
  const ext = name.split('.').pop().toLowerCase();
  return (
    {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', tif: 'image/tiff', tiff: 'image/tiff',
      webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', pdf: 'application/pdf',
      ai: 'application/postscript', eps: 'application/postscript', svg: 'image/svg+xml', psd: 'image/vnd.adobe.photoshop', psb: 'image/vnd.adobe.photoshop',
    }[ext] ?? ''
  );
}
