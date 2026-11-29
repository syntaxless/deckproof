/**
 * Browser decoding for production files: PSD/PSB, PDF (incl. PDF/X-4 and
 * .ai files saved with PDF compatibility), and the spot channels in TIFFs.
 * Heavy libraries load only when one of these files is opened.
 */
import {
  parsePsd, psdToRgba, inkCoverage, summarizeInks, parseImageResources, channelNames,
  channelDisplayInfo, overprintSpots, guessInkRgb, classifyInk, labToRgb,
} from './separations.js';

const canvasFrom = (rgba, w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return c;
};

// ---- PSD / PSB --------------------------------------------------------------------

export async function decodePsd(buffer, meta) {
  const psd = parsePsd(buffer);
  meta.pixelWidth = psd.width;
  meta.pixelHeight = psd.height;
  meta.embeddedDpi = psd.dpi;
  meta.colorSpace = psd.mode === 4 ? 'cmyk' : psd.mode === 3 ? 'rgb' : psd.mode === 7 ? 'spot' : psd.mode === 1 || psd.mode === 8 ? 'gray' : psd.modeName;
  meta.format = psd.psb ? 'PSB' : 'PSD';
  meta.depth = psd.depth;

  let rgba = psdToRgba(psd);
  const spotChannels = psd.extra.filter((e) => !e.isAlpha && !e.transparency);
  const alphaChannels = psd.extra.filter((e) => e.isAlpha && !e.transparency);

  // Layers: read names and pixels with ag-psd (only if the file has layers).
  let layers = [];
  try {
    const { readPsd } = await import('ag-psd');
    const doc = readPsd(buffer, { skipCompositeImageData: true, skipThumbnail: true, useImageData: false });
    layers = flattenLayers(doc.children ?? []);
    // No merged image saved (Maximize Compatibility off): build one from the layers.
    if (layers.length && isBlank(rgba)) {
      const c = document.createElement('canvas');
      c.width = psd.width;
      c.height = psd.height;
      const ctx = c.getContext('2d');
      for (const l of layers) if (l.visible && l.canvas) ctx.drawImage(l.canvas, l.left ?? 0, l.top ?? 0);
      rgba = ctx.getImageData(0, 0, c.width, c.height).data;
      meta.compositeFromLayers = true;
    }
  } catch (err) {
    console.warn('Layer read failed', err);
  }

  const notes = [];
  if (alphaChannels.length) notes.push(`${alphaChannels.length} alpha channel${alphaChannels.length > 1 ? 's' : ''} (${alphaChannels.map((a) => a.name).join(', ')}) ignored. Delete them or convert them to spot channels if they're meant to print.`);

  if (spotChannels.length) {
    meta.separations = summarizeInks('psd-channels', spotChannels.map((e) => ({
      name: e.name, coverage: inkCoverage(e.plane, true), rgb: e.display?.rgb ?? guessInkRgb(e.name),
    })));
  } else {
    // Layer-based separations: layers named after their Pantone colours.
    const inkLayers = layers.filter((l) => l.visible);
    const named = inkLayers.filter((l) => ['pantone', 'white'].includes(classifyInk(l.name).kind));
    if (named.length) {
      const area = psd.width * psd.height;
      meta.separations = summarizeInks('psd-layers', inkLayers.map((l) => ({
        name: l.name, coverage: l.canvas ? layerCoverage(l.canvas) * (l.canvas.width * l.canvas.height) / area : null, rgb: layerColor(l.canvas) ?? guessInkRgb(l.name),
      })));
    }
  }
  if (meta.separations) meta.separations.notes = notes;
  meta.layerCount = layers.length;
  meta.layerNames = layers.map((l) => ({ name: l.name, visible: l.visible }));
  return canvasFrom(rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba), psd.width, psd.height);
}

function flattenLayers(children, out = [], parentVisible = true) {
  for (const l of children) {
    const visible = parentVisible && !l.hidden;
    if (l.children) { flattenLayers(l.children, out, visible); continue; }
    if (/^background$/i.test(l.name ?? '')) continue; // ignored, like Apex's uploader
    out.push({ name: l.name ?? '', visible, canvas: l.canvas, left: l.left, top: l.top });
  }
  return out;
}

function isBlank(rgba) {
  for (let i = 0; i < rgba.length; i += 4 * 97) if (rgba[i] < 250 || rgba[i + 1] < 250 || rgba[i + 2] < 250 || rgba[i + 3] < 250) return false;
  return true;
}

function layerCoverage(canvas) {
  if (!canvas.width || !canvas.height) return 0;
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let on = 0, n = 0;
  for (let i = 3; i < d.length; i += 4 * 7) { n++; if (d[i] > 12) on++; }
  return n ? on / n : 0;
}

function layerColor(canvas) {
  if (!canvas?.width) return null;
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 11) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return n ? [r / n, g / n, b / n].map(Math.round) : null;
}

// ---- TIFF spot channels ----------------------------------------------------------------

/**
 * Pull spot channels out of a decoded UTIF page and overprint them on the
 * RGBA preview. Only 8-bit, interleaved TIFFs (what Photoshop writes).
 */
export function tiffSpots(ifd, rgba, meta) {
  const spp = ifd.t277?.[0] ?? 1;
  const bps = ifd.t258?.[0] ?? 8;
  const photometric = ifd.t262?.[0] ?? 2;
  const base = photometric === 5 ? 4 : photometric === 2 ? 3 : 1;
  const extraTypes = ifd.t338 ?? [];
  if (spp <= base || bps !== 8 || (ifd.t284?.[0] ?? 1) !== 1) return;
  const ps = ifd.t34377;
  const res = ps ? parseImageResources(ps instanceof Uint8Array ? ps : new Uint8Array(ps)) : {};
  const names = channelNames(res);
  const display = channelDisplayInfo(res);
  const w = ifd.width, h = ifd.height, n = w * h;
  const data = ifd.data;
  // Transparency comes from an alpha extra sample if there is one, otherwise
  // the image is opaque (UTIF can mistake the first spot channel for alpha).
  const alphaIdx = extraTypes.findIndex((t) => t === 1 || t === 2);
  for (let i = 0; i < n; i++) rgba[i * 4 + 3] = alphaIdx >= 0 ? data[i * spp + base + alphaIdx] : 255;
  const inks = [];
  let k = 0;
  for (let e = 0; e < spp - base; e++) {
    const type = extraTypes[e] ?? 0;
    if (type === 1 || type === 2) continue; // transparency, already in the preview
    const plane = new Uint8Array(n);
    for (let i = 0; i < n; i++) plane[i] = data[i * spp + base + e];
    const d = display[k];
    const name = names[k] ?? `Channel ${k + 1}`;
    k++;
    if (d?.kind === 'alpha') continue;
    // Which way round is "ink"? Photoshop stores spot plates like its CMYK
    // plates; work it out from the image edge, which is almost always bare.
    const inverted = edgeMean(plane, w, h) > 127;
    inks.push({ name, plane, inverted, rgb: d?.rgb ?? guessInkRgb(name), solidity: d?.opacity ?? 1 });
  }
  if (!inks.length) return;
  overprintSpots(rgba, inks);
  meta.separations = summarizeInks('tiff-channels', inks.map((i) => ({ name: i.name, coverage: inkCoverage(i.plane, i.inverted), rgb: i.rgb })));
  meta.separations.notes = [];
}

function edgeMean(p, w, h) {
  let s = 0, n = 0;
  for (let x = 0; x < w; x += 3) { s += p[x] + p[(h - 1) * w + x]; n += 2; }
  for (let y = 0; y < h; y += 3) { s += p[y * w] + p[y * w + w - 1]; n += 2; }
  return n ? s / n : 255;
}

// ---- PDF / AI ------------------------------------------------------------------------------

const PDF_RENDER_DPI = 200;
const PDF_MAX_SIDE = 8000;

export async function decodePdf(buffer, meta) {
  const head = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength)));
  if (!head.includes('%PDF')) {
    throw new Error(`This ${meta.fileName.split('.').pop().toUpperCase()} file has no PDF data to preview. In Illustrator, save it with "Create PDF Compatible File" on, or save as PDF/X-4.`);
  }
  const [{ inks, inkColors, colorSpaces, pdfx, fonts }, pdfjs] = await Promise.all([readPdfInks(buffer.slice(0)), loadPdfJs()]);
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)), isEvalSupported: false });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const box = page.getViewport({ scale: 1 }); // points
  const wIn = box.width / 72, hIn = box.height / 72;
  const scale = Math.min(PDF_RENDER_DPI / 72, PDF_MAX_SIDE / Math.max(box.width, box.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  // Transparent background: empty areas stay empty (knockout / bare wood).
  // (pass our own alpha-enabled context: pdf.js otherwise makes an opaque one)
  const canvasContext = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  await page.render({ canvas: null, canvasContext, viewport, background: 'rgba(0,0,0,0)' }).promise;
  const pageCount = doc.numPages;
  await task.destroy?.();

  meta.pixelWidth = canvas.width;
  meta.pixelHeight = canvas.height;
  meta.vector = true;
  meta.format = pdfx ? `PDF/X (${pdfx})` : 'PDF';
  meta.pdfx = pdfx;
  meta.pageInches = { width: wIn, height: hIn };
  meta.pageCount = pageCount ?? 1;
  meta.liveFonts = fonts;
  meta.colorSpace = colorSpaces.has('DeviceRGB') && !colorSpaces.has('DeviceCMYK') ? 'rgb'
    : colorSpaces.has('DeviceCMYK') ? 'cmyk'
    : inks.length ? 'spot' : 'unknown';
  if (inks.length) {
    meta.separations = summarizeInks('pdf', inks.map((name) => ({ name, coverage: null, rgb: inkColors[name] ?? undefined })));
    meta.separations.notes = [];
  }
  return canvas;
}

let pdfjsPromise;
function loadPdfJs() {
  pdfjsPromise ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return pdfjsPromise;
}

/** Walk every object in the PDF for Separation and DeviceN inks. */
export async function readPdfInks(buffer) {
  const { PDFDocument, PDFArray, PDFDict, PDFName, PDFRef, PDFStream, PDFString, PDFHexString } = await import('pdf-lib');
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  const ctx = doc.context;
  const inks = new Map(); // name -> rgb or null
  const fonts = new Set();
  const colorSpaces = new Set();
  const seen = new Set();
  const nameOf = (o) => (o instanceof PDFName ? o.decodeText?.() ?? o.asString().slice(1) : null);
  const visit = (o, depth = 0) => {
    if (!o || depth > 40) return;
    if (o instanceof PDFRef) {
      const key = o.toString();
      if (seen.has(key)) return;
      seen.add(key);
      visit(ctx.lookup(o), depth + 1);
      return;
    }
    if (o instanceof PDFName) {
      const n = nameOf(o);
      if (n === 'DeviceRGB' || n === 'DeviceCMYK' || n === 'DeviceGray') colorSpaces.add(n);
      return;
    }
    if (o instanceof PDFArray) {
      const first = nameOf(o.get(0));
      if (first === 'Separation') {
        const n = nameOf(o.get(1));
        if (n && n !== 'All' && n !== 'None' && !inks.get(n)) inks.set(n, separationRgb(ctx, o, { PDFArray, PDFDict, PDFName, PDFStream }));
      } else if (first === 'DeviceN') {
        const names = ctx.lookup(o.get(1));
        if (names instanceof PDFArray) for (let i = 0; i < names.size(); i++) {
          const n = nameOf(names.get(i));
          if (n && n !== 'None' && !/^(Cyan|Magenta|Yellow|Black)$/.test(n) && !inks.has(n)) inks.set(n, null);
        }
      } else if (first === 'ICCBased') {
        const s = ctx.lookup(o.get(1));
        const N = s instanceof PDFStream ? s.dict.get(PDFName.of('N'))?.asNumber?.() : null;
        if (N === 4) colorSpaces.add('DeviceCMYK');
        if (N === 3) colorSpaces.add('DeviceRGB');
      }
      for (let i = 0; i < o.size(); i++) visit(o.get(i), depth + 1);
      return;
    }
    if (o instanceof PDFStream) { visit(o.dict, depth + 1); return; }
    if (o instanceof PDFDict) {
      if (nameOf(o.get(PDFName.of('Type'))) === 'Font') {
        const bf = nameOf(o.get(PDFName.of('BaseFont')));
        if (bf && nameOf(o.get(PDFName.of('Subtype'))) !== 'Type3') fonts.add(bf.replace(/^[A-Z]{6}\+/, ''));
      }
      for (const [, v] of o.entries()) visit(v, depth + 1);
    }
  };
  for (const [ref] of ctx.enumerateIndirectObjects()) visit(ref);
  let pdfx = null;
  const info = ctx.lookup(ctx.trailerInfo.Info);
  const x = info instanceof PDFDict ? info.get(PDFName.of('GTS_PDFXVersion')) : null;
  if (x instanceof PDFString || x instanceof PDFHexString) pdfx = x.decodeText();
  if (!pdfx) {
    // PDF/X-4 declares itself in the XMP metadata, which is usually uncompressed.
    const text = new TextDecoder('latin1').decode(new Uint8Array(buffer));
    const m = text.match(/GTS_PDFXVersion[^A-Za-z0-9]{1,4}(PDF\/X-[0-9a-z:-]+)/i);
    if (m) pdfx = m[1];
  }
  if (!pdfx) {
    const intents = doc.catalog.get(PDFName.of('OutputIntents'));
    if (intents) pdfx = 'output intent set';
  }
  // Fonts only count if a page actually uses them; a font dictionary that's
  // reachable only from unused resources is rare enough to ignore.
  return { inks: [...inks.keys()], inkColors: Object.fromEntries(inks), colorSpaces, pdfx, fonts: [...fonts] };
}

/** Preview colour of a Separation ink: its tint transform at 100%. */
function separationRgb(ctx, arr, { PDFArray, PDFDict, PDFName, PDFStream }) {
  try {
    const alt = ctx.lookup(arr.get(2));
    const altName = alt instanceof PDFName ? alt.decodeText() : alt instanceof PDFArray ? ctx.lookup(alt.get(0))?.decodeText?.() : null;
    let fn = ctx.lookup(arr.get(3));
    if (fn instanceof PDFStream) fn = fn.dict;
    if (!(fn instanceof PDFDict)) return null;
    const c1 = ctx.lookup(fn.get(PDFName.of('C1')));
    if (!(c1 instanceof PDFArray)) return null;
    const v = c1.asArray().map((x) => ctx.lookup(x).asNumber());
    if (altName === 'DeviceCMYK' && v.length === 4) return v.slice(0, 3).map((c) => Math.round(255 * (1 - c) * (1 - v[3])));
    if (altName === 'DeviceRGB' && v.length === 3) return v.map((c) => Math.round(c * 255));
    if (altName === 'DeviceGray' && v.length === 1) return [v[0], v[0], v[0]].map((c) => Math.round(c * 255));
    if (altName === 'Lab' && v.length === 3) return labToRgb(v[0], v[1], v[2]);
    return null;
  } catch {
    return null;
  }
}
