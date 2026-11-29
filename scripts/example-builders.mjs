/**
 * Builders for spot colour example files (also used as test fixtures).
 * They write real PSD, TIFF and PDF structures by hand so the readers in
 * src/analysis are tested against the actual file formats.
 *
 * The design: a 9" x 34" full-bleed deck graphic in two spot inks plus a
 * white underlay: a PANTONE 186 C circle and stripes, and black type bars.
 */
import { writePsd } from 'ag-psd';

// ---- Artwork as ink masks -----------------------------------------------------------

/** Returns { w, h, inks: [{ name, rgb, mask: Uint8Array (0..255 ink) }] } */
export function exampleArt(dpi = 300) {
  const w = Math.round(9 * dpi), h = Math.round(34 * dpi);
  const red = new Uint8Array(w * h), black = new Uint8Array(w * h), white = new Uint8Array(w * h);
  const inch = dpi;
  const cx = w / 2, cy = h * 0.36, r = 2.8 * inch;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const d = Math.hypot(x - cx, y - cy);
      const inCircle = d < r;
      // Stripes under the circle.
      const sy = (y - (cy + r + 0.6 * inch)) / inch;
      const stripe = sy > 0 && sy < 4 && Math.abs(x - cx) < 3.2 * inch && (sy * 4) % 1 < 0.45;
      // Type bars near the tail.
      const ty = (y - h * 0.78) / inch;
      const bar = ty > 0 && ty < 3.6 && Math.abs(x - cx) < 2.6 * inch && Math.floor(ty / 0.9) % 1 === 0 && (ty % 0.9) < 0.55;
      if (inCircle || stripe) red[i] = 255;
      if (bar) black[i] = 255;
      if (inCircle || stripe || bar) white[i] = 255;
    }
  }
  return {
    w, h, dpi,
    inks: [
      { name: 'PANTONE 186 C', rgb: [200, 16, 46], mask: red },
      { name: 'black', rgb: [45, 41, 38], mask: black },
      { name: 'white', rgb: [255, 255, 255], mask: white },
    ],
  };
}

/** Composite RGB of the inks over white (white ink is invisible on white). */
function composite(art) {
  const { w, h, inks } = art;
  const rgb = [new Uint8Array(w * h).fill(255), new Uint8Array(w * h).fill(255), new Uint8Array(w * h).fill(255)];
  for (const ink of inks) {
    if (ink.name === 'white') continue;
    for (let i = 0; i < w * h; i++) {
      const a = ink.mask[i] / 255;
      if (!a) continue;
      for (let c = 0; c < 3; c++) rgb[c][i] = rgb[c][i] * (1 - a) + ink.rgb[c] * a;
    }
  }
  return rgb;
}

// ---- Byte helpers -----------------------------------------------------------------

class Bytes {
  constructor() { this.parts = []; this.length = 0; }
  u8(...v) { this.push(Uint8Array.from(v)); return this; }
  u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); return this.push(b); }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v); return this.push(b); }
  ascii(s) { return this.push(Uint8Array.from([...s].map((c) => c.charCodeAt(0)))); }
  push(b) { this.parts.push(b); this.length += b.length; return this; }
  done() { const out = new Uint8Array(this.length); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}

/** PackBits-compress one row. */
export function packBits(row) {
  const out = [];
  let i = 0;
  while (i < row.length) {
    let run = 1;
    while (i + run < row.length && row[i + run] === row[i] && run < 128) run++;
    if (run > 1) { out.push(257 - run, row[i]); i += run; continue; }
    let lit = 1;
    while (i + lit < row.length && lit < 128 && !(i + lit + 1 < row.length && row[i + lit] === row[i + lit + 1])) lit++;
    out.push(lit - 1, ...row.subarray(i, i + lit));
    i += lit;
  }
  return Uint8Array.from(out);
}

/** 8BIM resources: channel names (1045), display info (1077), resolution (1005). */
function photoshopResources(names, colors, dpi) {
  const res = new Bytes();
  const block = (id, data) => {
    res.ascii('8BIM').u16(id).u16(0).u32(data.length).push(data);
    if (data.length % 2) res.u8(0);
  };
  const n = new Bytes();
  for (const name of names) { n.u32(name.length); for (const ch of name) n.u16(ch.charCodeAt(0)); }
  block(1045, n.done());
  const d = new Bytes().u32(1);
  for (const c of colors) d.u16(0).u16(c[0] * 257).u16(c[1] * 257).u16(c[2] * 257).u16(0).u16(100).u8(2);
  block(1077, d.done());
  block(1005, new Bytes().u32(dpi * 65536).u16(1).u16(1).u32(dpi * 65536).u16(1).u16(1).done());
  return res.done();
}

// ---- PSD with spot channels ---------------------------------------------------------

/** RGB PSD, merged image + one spot channel per ink. Spot plates: 0 = full ink. */
export function psdWithSpotChannels(art = exampleArt(), { rle = true } = {}) {
  const { w, h, inks } = art;
  const rgb = composite(art);
  const planes = [...rgb, ...inks.map((ink) => ink.mask.map((v) => 255 - v))];
  const b = new Bytes();
  b.ascii('8BPS').u16(1).u8(0, 0, 0, 0, 0, 0).u16(planes.length).u32(h).u32(w).u16(8).u16(3);
  b.u32(0); // colour mode data
  const res = photoshopResources(inks.map((i) => i.name), inks.map((i) => i.rgb), art.dpi);
  b.u32(res.length).push(res);
  b.u32(0); // no layers
  if (!rle) {
    b.u16(0);
    for (const p of planes) b.push(p);
    return b.done();
  }
  b.u16(1);
  const rows = [];
  for (const p of planes) for (let y = 0; y < h; y++) rows.push(packBits(p.subarray(y * w, (y + 1) * w)));
  for (const r of rows) b.u16(r.length);
  for (const r of rows) b.push(r);
  return b.done();
}

// ---- PSD with one layer per Pantone colour ---------------------------------------------

export function psdWithInkLayers(art = exampleArt()) {
  const { w, h, inks } = art;
  const rgb = composite(art);
  const comp = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { comp[i * 4] = rgb[0][i]; comp[i * 4 + 1] = rgb[1][i]; comp[i * 4 + 2] = rgb[2][i]; comp[i * 4 + 3] = 255; }
  const layer = (ink) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4] = ink.rgb[0]; data[i * 4 + 1] = ink.rgb[1]; data[i * 4 + 2] = ink.rgb[2]; data[i * 4 + 3] = ink.mask[i]; }
    return { name: ink.name, top: 0, left: 0, imageData: { width: w, height: h, data } };
  };
  const psd = {
    width: w, height: h,
    imageData: { width: w, height: h, data: comp },
    // Bottom to top: white underlay, then colours.
    children: [layer(inks[2]), layer(inks[0]), layer(inks[1])],
    imageResources: { resolutionInfo: { horizontalResolution: art.dpi, horizontalResolutionUnit: 'PPI', widthUnit: 'Inches', verticalResolution: art.dpi, verticalResolutionUnit: 'PPI', heightUnit: 'Inches' } },
  };
  return new Uint8Array(writePsd(psd, { generateThumbnail: false, compress: false }));
}

// ---- TIFF with spot channels -----------------------------------------------------------

/** RGB TIFF + one extra sample per ink, PackBits, Photoshop resources in tag 34377. */
export function tiffWithSpotChannels(art = exampleArt()) {
  const { w, h, inks } = art;
  const rgb = composite(art);
  const spp = 3 + inks.length;
  const strips = [];
  const row = new Uint8Array(w * spp);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      row[x * spp] = rgb[0][i]; row[x * spp + 1] = rgb[1][i]; row[x * spp + 2] = rgb[2][i];
      inks.forEach((ink, k) => { row[x * spp + 3 + k] = 255 - ink.mask[i]; });
    }
    strips.push(packBits(row));
  }
  const ps = photoshopResources(inks.map((i) => i.name), inks.map((i) => i.rgb), art.dpi);
  // Layout: header, IFD, then out-of-line values, then strip data.
  const tags = [];
  const extra = [];
  let extraLen = 0;
  const addExtra = (bytes) => { const off = extraLen; extra.push(bytes); extraLen += bytes.length + (bytes.length % 2); if (bytes.length % 2) extra.push(new Uint8Array(1)); return off; };
  const shorts = (arr) => { const b = new Bytes(); arr.forEach((v) => b.u16(v)); return b.done(); };
  const longs = (arr) => { const b = new Bytes(); arr.forEach((v) => b.u32(v)); return b.done(); };
  const T = (tag, type, count, valueOrBytes) => tags.push({ tag, type, count, v: valueOrBytes });
  T(256, 4, 1, w); T(257, 4, 1, h);
  T(258, 3, spp, shorts(new Array(spp).fill(8)));
  T(259, 3, 1, 32773); T(262, 3, 1, 2);
  T(273, 4, h, 'STRIPOFFSETS');
  T(277, 3, 1, spp); T(278, 4, 1, 1);
  T(279, 4, h, longs(strips.map((s) => s.length)));
  T(282, 5, 1, longs([art.dpi, 1])); T(283, 5, 1, longs([art.dpi, 1]));
  T(284, 3, 1, 1); T(296, 3, 1, 2);
  T(338, 3, inks.length, inks.length === 1 ? 0 : shorts(new Array(inks.length).fill(0)));
  T(34377, 1, ps.length, ps);
  tags.sort((a, b) => a.tag - b.tag);
  const ifdStart = 8;
  const ifdSize = 2 + tags.length * 12 + 4;
  const extraStart = ifdStart + ifdSize;
  // Offsets for out-of-line values.
  for (const t of tags) {
    if (t.v === 'STRIPOFFSETS') { t.off = addExtra(new Uint8Array(h * 4)); t.isOffsets = true; }
    else if (t.v instanceof Uint8Array && t.v.length > 4) t.off = addExtra(t.v);
  }
  const dataStart = extraStart + extraLen;
  const stripOffsets = [];
  let o = dataStart;
  for (const s of strips) { stripOffsets.push(o); o += s.length; }
  const b = new Bytes();
  b.ascii('MM').u16(42).u32(ifdStart);
  b.u16(tags.length);
  for (const t of tags) {
    b.u16(t.tag).u16(t.type).u32(t.count);
    if (t.isOffsets || (t.v instanceof Uint8Array && t.v.length > 4)) b.u32(extraStart + t.off);
    else if (t.v instanceof Uint8Array) { const p = new Uint8Array(4); p.set(t.v); b.push(p); }
    else if (t.type === 3) b.u16(t.v).u16(0);
    else b.u32(t.v);
  }
  b.u32(0);
  const extraBytes = new Bytes();
  for (const e of extra) extraBytes.push(e);
  const eb = extraBytes.done();
  const offTag = tags.find((t) => t.isOffsets);
  for (let i = 0; i < h; i++) new DataView(eb.buffer).setUint32(offTag.off + i * 4, stripOffsets[i]);
  b.push(eb);
  for (const s of strips) b.push(s);
  return b.done();
}

// ---- PDF/X-4 style PDF with Separation inks ---------------------------------------------

/** Vector PDF, 9" x 34" page, two Separation inks plus white, tagged PDF/X-4 in XMP. */
export function pdfWithSpotInks() {
  const W = 9 * 72, H = 34 * 72;
  const cx = W / 2, cy = H * (1 - 0.36), r = 2.8 * 72;
  const k = 0.5523 * r;
  const circle = `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c f`;
  let stripes = '';
  for (let s = 0; s < 16; s++) stripes += `${cx - 3.2 * 72} ${cy - r - 0.6 * 72 - (s + 0.45) * 18} ${6.4 * 72} ${0.45 * 18} re f\n`;
  let bars = '';
  for (let s = 0; s < 4; s++) bars += `${cx - 2.6 * 72} ${H * 0.22 - (s * 0.9 + 0.55) * 72} ${5.2 * 72} ${0.55 * 72} re f\n`;
  const content = `/CS1 cs 1 scn\n${circle}\n${stripes}/CS2 cs 1 scn\n${bars}`;
  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/"><pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const objs = [
    `<< /Type /Catalog /Pages 2 0 R /Metadata 7 0 R >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [0 0 ${W} ${H}] /Resources << /ColorSpace << /CS1 4 0 R /CS2 5 0 R /CS3 8 0 R >> >> /Contents 6 0 R >>`,
    `[/Separation /PANTONE#20186#20C /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0.81 0.04] /N 1 >>]`,
    `[/Separation /black /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0.3 0.3 0.3 1] /N 1 >>]`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>\nstream\n${xmp}\nendstream`,
    `[/Separation /white /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 0 0 0] /N 1 >>]`,
  ];
  let pdf = '%PDF-1.6\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (Spot colour example) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from([...pdf].map((c) => c.charCodeAt(0) & 255));
}
