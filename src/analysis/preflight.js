/**
 * Artwork preflight: runs every check and recommends a print method.
 *
 * Pure function, no DOM. All thresholds come from config/preflight-rules.js.
 *
 * input = {
 *   meta:     { fileName, mime, bytes, pixelWidth, pixelHeight, colorSpace, embeddedDpi }
 *   analysis: {width, height, data}   downsampled RGBA copy, same aspect ratio
 *   native:   { luma(x, y) }          luminance at native pixel coords (optional)
 *   nativeCrop: {width, height, data} native-resolution crop for sharpness (optional)
 *   shape:    entry from config/shapes.js
 *   options:  see DEFAULT_OPTIONS below
 * }
 */
import { PREFLIGHT_RULES, PRINT_METHODS, FINISHES, COLOR_MODES, BACKGROUNDS, EXTRAS } from '../config/preflight-rules.js';
import { outlinePolygon, signedDistanceToEdge, truckHolePositions, TRUCK_HOLE_PATTERNS } from '../config/shapes.js';
import { computePlacement, deckToImage, imageToDeck } from './placement.js';
import {
  alphaStats,
  contentBounds,
  edgeMagnitude,
  gradientShare,
  lumaArray,
  outOfGamutShare,
  palette,
  sharpness,
} from './metrics.js';

const RANK = { pass: 0, info: 0, warn: 1, fail: 2 };

export const DEFAULT_OPTIONS = {
  fit: 'cover',
  finish: 'regular',
  method: 'digital', // screen methods only when an experienced artist picks them
  colorMode: 'auto', // auto | spot | process
  quantity: 25,
  background: 'none',
  veneer: 'maple',
  extras: { metallic: false, specialty: false, foil: false, woodBurn: false },
};

export function runPreflight(input, rules = PREFLIGHT_RULES) {
  const { meta, analysis, shape } = input;
  const options = { ...DEFAULT_OPTIONS, ...input.options, extras: { ...DEFAULT_OPTIONS.extras, ...input.options?.extras } };
  const checks = [];
  const add = (c) => checks.push(c);

  const placement = computePlacement(meta.pixelWidth, meta.pixelHeight, shape, options.fit);
  const luma = lumaArray(analysis);

  // ---- File ---------------------------------------------------------------
  add(checkFileType(meta, rules));

  // ---- Resolution -----------------------------------------------------------
  add(meta.vector
    ? { id: 'resolution', title: 'Resolution at print size', status: 'pass', detail: 'Vector art scales to any size without losing detail.', source: 'Artwork Info' }
    : checkResolution(placement, rules));
  if (input.nativeCrop && !meta.vector) add(checkSharpness(input.nativeCrop, rules));

  // ---- Size and layout ---------------------------------------------------------
  add(checkAspect(meta, shape, placement, rules));

  const zones = zoneStats(analysis, luma, shape, placement, rules);
  add(checkBleed(zones, placement, options, rules));
  add(checkSafeArea(zones, rules));

  // ---- Template lines and truck holes baked into the art ---------------------------
  const tl = templateLayerCheck(meta, rules);
  if (tl) add(tl);
  if (meta.liveFonts?.length) {
    add({ id: 'live-fonts', title: 'Text converted to outlines', status: 'warn', source: 'Artwork Info',
      detail: `The PDF still has live text (${meta.liveFonts.slice(0, 3).join(', ')}${meta.liveFonts.length > 3 ? ', …' : ''}). Fonts can be substituted at production and print wrong.`,
      fix: 'In Illustrator, select all text and use Type > Create Outlines before saving the PDF/X-4.' });
  }
  const lumaAt = input.native?.luma ?? ((x, y) => sampleLuma(analysis, luma, x * (analysis.width / meta.pixelWidth), y * (analysis.height / meta.pixelHeight)));
  add(checkTemplateArtifacts(lumaAt, shape, placement, rules));

  // ---- Colour ---------------------------------------------------------------
  const oog = outOfGamutShare(analysis, 2);
  add(checkColorMode(meta, oog, rules));

  const alpha = alphaStats(analysis);
  const alphaCheck = checkTransparency(alpha, options);
  if (alphaCheck) add(alphaCheck);

  // ---- Complexity -> print method ---------------------------------------------
  const pal = palette(analysis, rules.complexity.paletteTolerance, rules.complexity.paletteCoverage);
  const grad = gradientShare(analysis, luma);
  const hasGradients = grad > rules.complexity.gradientShare;
  const bounds = contentBounds(analysis);
  const contentSize = contentSizeInches(bounds, placement, shape);

  // A plain background around a smaller graphic is bare deck (or a stocked
  // background colour), so it doesn't count as an ink colour.
  const sep = meta.separations;
  const inkColors = sep?.colorInks.length
    ? sep.colorInks.length
    : Math.max(1, pal.count - (contentSize.fullBleed || bounds.background === 'transparent' || !bounds.background ? 0 : 1));
  const art = { separations: sep ?? null, colors: inkColors, totalColors: pal.count, background: bounds.background, palette: pal.colors, gradientShare: grad, hasGradients, contentSize, bounds, alpha, outOfGamut: oog };
  const recommendation = recommendMethod(art, options, rules);
  const chosen = options.method;
  const colorMode = options.colorMode === 'auto' ? recommendation.colorMode : options.colorMode;
  add(colorModeCheck(colorMode, art, rules));
  const inkCheck = checkInks(sep, colorMode, rules, meta);
  if (inkCheck) add(inkCheck);
  for (const c of methodChecks(chosen, art, options, rules)) add(c);
  add(finishCheck(chosen, options, art));
  for (const c of optionChecks(chosen, art, options)) add(c);

  const status = checks.reduce((s, c) => (RANK[c.status] > RANK[s] ? c.status : s), 'pass');
  return {
    status,
    printReady: status !== 'fail',
    checks,
    recommendation: { ...recommendation, chosen, chosenName: PRINT_METHODS[chosen].name, chosenColorMode: colorMode },
    stats: {
      dpi: placement.dpi,
      placement,
      colors: art.colors,
      separations: sep ?? null,
      vector: !!meta.vector,
      totalColors: pal.count,
      background: bounds.background,
      palette: pal.colors,
      gradientShare: grad,
      outOfGamutShare: oog,
      contentSize,
      zones: { bleedBlankShare: zones.bleedBlankShare, dangerDetailShare: zones.dangerDetailShare },
    },
    hotspots: zones.hotspots,
  };
}

// ---------------------------------------------------------------------------

/**
 * Spot colour separations found in the file: ink names, unused plates,
 * white ink, and what happens to them with the chosen colour mode.
 * Naming rules follow what production expects (and Apex's uploader):
 * Pantone Solid Coated names, "white"/"solid white" for white ink,
 * "black"/"solid black" for Pantone Black C.
 */
export function checkInks(sep, colorMode, rules, meta = {}) {
  const base = { id: 'spot-inks', title: 'Spot colour inks', source: 'Printing 101, Artwork Info' };
  if (!sep) {
    if (colorMode !== 'spot') return null;
    const fmt = (meta.mime ?? '').includes('png') || (meta.mime ?? '').includes('jpeg') ? 'PNG and JPEG files can\'t hold spot colours, so ' : '';
    return { ...base, status: 'info', detail: `No spot colour separations in this file. ${fmt}Production will match each flat colour to the closest Pantone Solid Coated ink.`, fix: 'For exact inks, send a PDF/X-4 with Pantone swatches, a PSD with spot channels or one layer per Pantone colour, or a TIFF with spot channels.' };
  }
  const how = { 'psd-channels': 'spot channels', 'psd-layers': 'layers', 'tiff-channels': 'spot channels', pdf: 'spot swatches' }[sep.source] ?? 'inks';
  const list = sep.inks.map((i) => i.label).join(', ');
  const unknown = sep.inks.filter((i) => i.kind === 'unknown');
  const uncoated = sep.inks.filter((i) => i.kind === 'pantone' && i.suffix && !i.coated);
  const process = sep.inks.filter((i) => i.kind === 'process');
  const unused = sep.inks.filter((i) => i.coverage === 0);
  const notes = [...(sep.notes ?? [])];
  if (sep.white) notes.push('White ink found: it prints as its own white layer.');
  if (colorMode === 'process') notes.push('With CMYK process, each Pantone is matched as closely as CMYK allows.');
  const detail = (lead) => [lead, ...notes].join(' ');
  if (unknown.length) {
    return { ...base, status: 'fail', detail: detail(`${sep.inks.length} ${how} found (${list}). Not a Pantone or ink name: ${unknown.map((i) => `"${i.name}"`).join(', ')}.`),
      fix: `Name each ${how === 'layers' ? 'layer' : 'channel or swatch'} after its Pantone Solid Coated colour, e.g. "PANTONE 186 C". Use "white" for white ink and "black" for Pantone Black C. ${how === 'layers' ? 'Groups and a layer named "Background" are ignored.' : ''}`.trim() };
  }
  if (uncoated.length || process.length || unused.length) {
    const issues = [];
    if (uncoated.length) issues.push(`${uncoated.map((i) => i.label).join(', ')} ${uncoated.length === 1 ? 'is' : 'are'} not a Solid Coated (C) swatch`);
    if (process.length) issues.push(`${process.map((i) => i.name).join(', ')} ${process.length === 1 ? 'is a process colour' : 'are process colours'} saved as a spot ink`);
    if (unused.length) issues.push(`${unused.map((i) => i.label).join(', ')} ${unused.length === 1 ? 'has' : 'have'} nothing on ${unused.length === 1 ? 'it' : 'them'}`);
    return { ...base, status: 'warn', detail: detail(`${sep.inks.length} ${how} found (${list}). ${issues.join('; ')}.`),
      fix: 'Use PANTONE+ Solid Coated swatches, keep them as Spot colours (not converted to process), and delete unused swatches or channels.' };
  }
  return { ...base, status: 'pass', detail: detail(`${sep.inks.length} ${how} found: ${list}.`) };
}

function templateLayerCheck(meta, rules) {
  const re = new RegExp(rules.layout.templateLayerPattern, 'i');
  const hits = (meta.layerNames ?? []).filter((l) => l.visible && re.test(l.name));
  if (!hits.length) return null;
  return { id: 'template-layers', title: 'Template and guide layers', status: 'warn', source: 'Top Problems #3',
    detail: `Visible layer${hits.length === 1 ? '' : 's'} ${hits.map((h) => `"${h.name}"`).join(', ')} look like template, guide or info layers. Anything visible prints.`,
    fix: 'Hide or delete template, guide and info layers before saving.' };
}

function checkFileType(meta, rules) {
  const ext = (meta.fileName?.split('.').pop() ?? '').toLowerCase();
  const base = { id: 'file-type', title: 'File type', source: 'Artwork Info' };
  if (meta.bytes > rules.files.maxBytes) {
    return { ...base, status: 'fail', detail: `File is ${(meta.bytes / 1048576).toFixed(0)} MB. The limit is ${Math.round(rules.files.maxBytes / 1048576)} MB.`, fix: 'Save a compressed JPEG or flattened TIFF, or a PDF/X-4 for vector art.' };
  }
  if (meta.format?.startsWith('PDF')) {
    if (meta.pdfx) return { ...base, status: 'pass', detail: `${meta.format}. PDF/X-4 is the preferred format for vector and spot colour art.` };
    return { ...base, status: 'pass', detail: `${ext === 'ai' ? 'Illustrator file (PDF compatible)' : 'PDF'}. PDF/X-4 is preferred: in Illustrator, Save As PDF with the PDF/X-4:2008 preset.` };
  }
  if (meta.format === 'PSD' || meta.format === 'PSB') {
    const layers = meta.layerCount ? ` with ${meta.layerCount} layer${meta.layerCount === 1 ? '' : 's'}` : '';
    if (meta.compositeFromLayers) return { ...base, status: 'warn', detail: `${meta.format}${layers}, saved without a merged image. The proof was built from the layers, which can differ from Photoshop (blend modes and effects aren't applied).`, fix: 'Save with Maximize Compatibility on (Preferences > File Handling).' };
    return { ...base, status: 'pass', detail: `Photoshop ${meta.format}${layers}.` };
  }
  if (meta.vector) {
    return { ...base, status: 'pass', detail: 'Vector file (SVG). Vector art is preferred for screen printing.' };
  }
  if (rules.files.rasterAccepted.includes(meta.mime)) {
    return { ...base, status: 'pass', detail: `${ext.toUpperCase() || meta.mime} raster file.` };
  }
  if (rules.files.rasterTolerated.includes(meta.mime)) {
    return { ...base, status: 'warn', detail: `${ext.toUpperCase()} is accepted for the proof, but the factory works from TIFF or JPEG.`, fix: 'Export a 300 dpi CMYK TIFF or JPEG for production.' };
  }
  return { ...base, status: 'fail', detail: `Unsupported file type (${meta.mime || ext}).`, fix: 'Upload a TIFF, JPEG or PNG.' };
}

function checkResolution(placement, rules) {
  const dpi = Math.round(placement.dpi);
  const base = { id: 'resolution', title: 'Resolution at print size', source: 'Top Problems #1, Artwork Templates' };
  const need = (inches) => Math.ceil(inches * rules.resolution.targetDpi);
  if (dpi >= rules.resolution.passDpi) return { ...base, status: 'pass', detail: `${dpi} dpi at actual size.` };
  const fix = `Re-export from the original file at ${rules.resolution.targetDpi} dpi or more (about ${need(placement.artWidth)} x ${need(placement.artLength)} px). Upsizing in Photoshop won't add detail. Solid logos can be redrawn or traced as vectors.`;
  if (dpi >= rules.resolution.failDpi) {
    return { ...base, status: 'warn', detail: `${dpi} dpi at actual size, under the ${rules.resolution.targetDpi} dpi target. Edges and fine detail may print soft. Rough or distressed art can still look fine.`, fix };
  }
  return { ...base, status: 'fail', detail: `${dpi} dpi at actual size. The print will look pixelated or blurry.`, fix };
}

function checkSharpness(crop, rules) {
  const s = sharpness(crop);
  const base = { id: 'sharpness', title: 'Real detail (not enlarged)', source: 'Top Problems #1' };
  if (s === null) return { ...base, status: 'info', detail: 'Not enough hard edges to judge sharpness.' };
  if (s < rules.resolution.sharpnessWarn) {
    return { ...base, status: 'warn', detail: `Edges look soft (score ${s.toFixed(2)}), which usually means the image was enlarged from a smaller file.`, fix: 'Use the original high-resolution file. Enlarging adds pixels but not detail.' };
  }
  return { ...base, status: 'pass', detail: `Edges are crisp (score ${s.toFixed(2)}).` };
}

function checkAspect(meta, shape, placement, rules) {
  const target = shape.bleed.width / shape.bleed.length;
  const actual = meta.pixelWidth / meta.pixelHeight;
  const diff = Math.abs(actual - target) / target;
  const base = { id: 'aspect', title: 'Sized to the template', source: 'Top Problems #2, Artwork Templates' };
  const size = `${shape.bleed.width}" x ${shape.bleed.length}"`;
  if (actual > 1) {
    return { ...base, status: 'fail', detail: 'The artwork is landscape. Deck art is tall and narrow.', fix: `Rotate the art so the nose is at the top, and size it to ${size}.` };
  }
  if (diff <= rules.layout.aspectTolerance) return { ...base, status: 'pass', detail: `Proportions match the ${size} full-bleed template.` };
  if (shape.bleed.width <= 9.01) {
    const alt = (rules.layout.altArtboards ?? []).find((a) => Math.abs(actual - a.width / a.length) / (a.width / a.length) <= rules.layout.aspectTolerance);
    if (alt) return { ...base, status: 'pass', detail: `Proportions match the ${alt.name} artboard.` };
  }
  const pct = Math.round((placement.fit === 'cover' ? placement.croppedShare : placement.uncoveredShare) * 100);
  return {
    ...base,
    status: 'warn',
    detail:
      placement.fit === 'cover'
        ? `Proportions don't match the ${size} template, so about ${pct}% of the art is cropped off to fill the deck.`
        : `Proportions don't match the ${size} template, so about ${pct}% of the bleed area has no art.`,
    fix: `Build the art on the ${shape.name} template at ${size} so nothing important is cropped.`,
  };
}

/** Classify the artwork's pixels into bleed / danger / safe zones of the deck. */
function zoneStats(img, luma, shape, placement, rules) {
  const { width, height, data } = img;
  const grid = distanceGrid(shape);
  const edges = edgeMagnitude(img, luma);
  const { bleedPastEdge, safeInsideEdge, edgeDetailThreshold } = rules.layout;
  let bleedN = 0, bleedBlank = 0, dangerN = 0, dangerDetail = 0, dangerBlank = 0;
  const hotspots = [];
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / 400000)));
  for (let py = 0; py < height; py += step) {
    for (let px = 0; px < width; px += step) {
      const [x, y] = imageToDeck(placement, px + 0.5, py + 0.5, width, height);
      const d = grid.lookup(x, y);
      if (d < -bleedPastEdge || d >= safeInsideEdge) continue;
      const i = py * width + px;
      const p = i * 4;
      const blank = data[p + 3] < 128 || (data[p] > 245 && data[p + 1] > 245 && data[p + 2] > 245);
      if (d < 0) {
        bleedN++;
        if (blank) bleedBlank++;
      } else {
        dangerN++;
        if (blank) dangerBlank++;
        if (edges[i] > edgeDetailThreshold) {
          dangerDetail++;
          if (hotspots.length < 4000) hotspots.push([x, y]);
        }
      }
    }
  }
  // Pixels of the bleed band that fall outside the image entirely (contain fit).
  const uncovered = bleedUncoveredShare(shape, placement, grid, rules);
  return {
    bleedBlankShare: bleedN ? bleedBlank / bleedN : 0,
    dangerBlankShare: dangerN ? dangerBlank / dangerN : 0,
    dangerDetailShare: dangerN ? dangerDetail / dangerN : 0,
    bleedUncovered: uncovered,
    hotspots,
  };
}

function bleedUncoveredShare(shape, placement, grid, rules) {
  let n = 0, out = 0;
  const halfW = placement.artWidth / 2, halfL = placement.artLength / 2;
  for (let y = -shape.length / 2 - 0.5; y <= shape.length / 2 + 0.5; y += 0.1) {
    for (let x = -shape.width / 2 - 0.5; x <= shape.width / 2 + 0.5; x += 0.1) {
      if (grid.lookup(x, y) < -rules.layout.bleedPastEdge) continue;
      n++;
      if (Math.abs(x) > halfW || Math.abs(y) > halfL) out++;
    }
  }
  return n ? out / n : 0;
}

function checkBleed(z, placement, options, rules) {
  const base = { id: 'bleed', title: `Bleed (${rules.layout.bleedPastEdge}" past the edge)`, source: 'Top Problems #2, Artwork Templates' };
  if (z.bleedUncovered > 0.002) {
    return { ...base, status: 'fail', detail: `The art doesn't reach past the deck edge in places (${(z.bleedUncovered * 100).toFixed(1)}% of the deck plus bleed has no art).`, fix: 'Extend the background past the deck outline to the full template size, or switch the fit to "Fill deck".' };
  }
  if (z.bleedBlankShare > 0.5 && z.dangerBlankShare < 0.3 && options.finish !== 'knockout') {
    return { ...base, status: 'warn', detail: 'The art seems to stop at the deck outline, with white or empty space in the bleed. A small shift will show a white sliver along the edge.', fix: 'Carry the background colour or pattern out to the edge of the template.' };
  }
  return { ...base, status: 'pass', detail: 'Art extends past the deck edge into the bleed.' };
}

function checkSafeArea(z, rules) {
  const base = { id: 'safe-area', title: 'Important art away from the edge', source: 'Artwork Templates, Top Problems #2' };
  const pct = (z.dangerDetailShare * 100).toFixed(1);
  if (z.dangerDetailShare > rules.layout.edgeDetailWarnShare) {
    return { ...base, status: 'warn', detail: `High-contrast detail sits within ${rules.layout.safeInsideEdge}" of the deck edge (${pct}% of that band). Text, logos or faces here can be trimmed or sanded off when the print shifts. Highlighted in red on the flat proof.`, fix: `Move text and key elements at least ${rules.layout.safeInsideEdge}" inside the deck outline. All-over patterns are fine to leave.` };
  }
  return { ...base, status: 'pass', detail: 'No important-looking detail close to the deck edge.' };
}

function checkTemplateArtifacts(lumaAt, shape, placement, rules) {
  const t = rules.templateArtifacts;
  const base = { id: 'template-lines', title: 'No deck outline or truck holes in the art', source: 'Top Problems #3' };
  const ppi = placement.dpi;
  const poly = outlinePolygon(shape, 120);
  // A real template line sits at a consistent offset from our outline, so we
  // record where each thin line was found and count only the common offset.
  let samples = 0;
  const offsets = [];
  const stepIn = Math.max(0.5 / ppi, 0.008);
  for (let i = 0; i < poly.length; i += 2) {
    const [x, y] = poly[i];
    const [nx0, ny0] = poly[(i + 2) % poly.length];
    let tx = nx0 - x, ty = ny0 - y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const nx = ty, ny = -tx;
    samples++;
    const at = (o) => {
      const [px, py] = deckToImage(placement, x + nx * o, y + ny * o);
      return lumaAt(px, py);
    };
    for (let k = 0; k * stepIn <= 0.12; k++) {
      let hit = null;
      for (const off of k === 0 ? [0] : [k * stepIn, -k * stepIn]) {
        const c = at(off), a = at(off + 0.1), b = at(off - 0.1);
        if ((c - a > t.lineContrast && c - b > t.lineContrast) || (a - c > t.lineContrast && b - c > t.lineContrast)) { hit = off; break; }
      }
      if (hit !== null) { offsets.push(hit); break; }
    }
  }
  let hits = 0;
  for (const o of offsets) {
    const near = offsets.filter((q) => Math.abs(q - o) <= 0.03).length;
    if (near > hits) hits = near;
  }
  const outlineShare = samples ? hits / samples : 0;

  let holeHits = 0;
  const pat = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'];
  const r = pat.diameter / 2;
  for (const [hx, hy] of truckHolePositions(shape)) {
    const ring = [], inner = [], outer = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const pt = (rad) => lumaAt(...deckToImage(placement, hx + Math.cos(a) * rad, hy + Math.sin(a) * rad));
      ring.push(pt(r));
      inner.push(pt(r * 0.3));
      outer.push(pt(r * 2.4));
    }
    const mean = (v) => v.reduce((s, q) => s + q, 0) / v.length;
    const centre = lumaAt(...deckToImage(placement, hx, hy));
    const o = mean(outer);
    if (Math.abs(mean(ring) - o) > t.holeContrast || Math.abs((centre + mean(inner)) / 2 - o) > t.holeContrast) holeHits++;
  }

  const parts = [];
  if (outlineShare >= t.outlineHitShare) parts.push(`a line follows the ${shape.name} outline`);
  if (holeHits >= t.holeHits) parts.push(`${holeHits} of 8 truck hole marks are visible`);
  if (parts.length) {
    return { ...base, status: 'fail', detail: `It looks like template guides are flattened into the art: ${parts.join(' and ')}. They will print on the deck.`, fix: 'Hide the template layer (or delete the outline and truck holes) and re-export full bleed.' };
  }
  return { ...base, status: 'pass', detail: 'No template outline or truck hole marks found.' };
}

function checkColorMode(meta, oog, rules) {
  const base = { id: 'color-mode', title: 'File colour space (CMYK)', source: 'Artwork Info, Printing 101' };
  const oogPct = (oog * 100).toFixed(1);
  if (meta.colorSpace === 'cmyk') return { ...base, status: 'pass', detail: 'File is CMYK.' };
  if (meta.colorSpace === 'spot') return { ...base, status: 'pass', detail: 'File is built from spot colour inks only.' };
  if (meta.separations?.colorInks.length && !meta.separations.inks.some((i) => i.kind === 'process')) {
    return { ...base, status: 'pass', detail: `Spot inks are printed from the separations in your file. The ${meta.colorSpace === 'rgb' ? 'RGB' : meta.colorSpace.toUpperCase()} image is only used for the preview.` };
  }
  if (meta.colorSpace === 'unknown' || meta.colorSpace === 'lab') return { ...base, status: 'info', detail: `Couldn't tell the file's colour space${meta.colorSpace === 'lab' ? ' (Lab)' : ''}. Colours will be converted to CMYK for print if needed.`, fix: 'Build the file in CMYK, or with Pantone Solid Coated spot colours.' };
  const shift = oog > rules.color.outOfGamutWarnShare;
  const status = rules.color.requireCmyk ? 'fail' : 'warn';
  return {
    ...base,
    status,
    detail:
      `File is ${meta.colorSpace === 'gray' ? 'grayscale' : 'RGB'}. It will be converted to CMYK for print.` +
      (shift ? ` About ${oogPct}% of the art uses colours brighter than CMYK can print (estimate), so those will look duller.` : ' Colours look printable, so the shift should be small.'),
    fix: 'Convert to CMYK in Photoshop or Illustrator and check the colours before submitting. For an exact brand colour, specify a Pantone Solid Coated swatch.',
  };
}

function checkTransparency(alpha, options) {
  if (!alpha.hasAlpha || alpha.transparentShare + alpha.partialShare < 0.001) return null;
  const base = { id: 'transparency', title: 'Transparent areas', source: 'Skateboard Manufacturing, print options' };
  if (options.finish === 'regular' && alpha.transparentShare > 0.3) {
    return { ...base, status: 'warn', detail: `${Math.round(alpha.transparentShare * 100)}% of the file is transparent. Transparent areas usually mean knockout (no ink, bare wood shows), but with a Regular finish they print white.`, fix: 'Choose the Knockout finish for bare wood. If you want white there, keep Regular.' };
  }
  if (options.finish === 'regular') {
    return { ...base, status: 'info', detail: `${Math.round(alpha.transparentShare * 100)}% of the file is transparent. With a regular print those areas print white.`, fix: 'Choose the Knockout finish if you want bare wood there.' };
  }
  if (options.finish === 'knockout' && alpha.partialShare > 0.01) {
    return { ...base, status: 'warn', detail: 'Soft or semi-transparent edges with a knockout print. Knockout needs hard edges; soft edges get a white halo or are cut off.', fix: 'Make the edge between art and bare wood a clean, hard edge.' };
  }
  return { ...base, status: 'info', detail: 'Transparent areas will show bare wood.' };
}

function contentSizeInches(bounds, placement, shape) {
  const w = (bounds.x1 - bounds.x0) * placement.artWidth;
  const l = (bounds.y1 - bounds.y0) * placement.artLength;
  return {
    width: Math.min(w, shape.bleed.width),
    length: Math.min(l, shape.bleed.length),
    background: bounds.background,
    fullBleed: bounds.background === null,
  };
}

/**
 * Recommendation. Business rule: always a digital heat transfer (screen
 * methods are never suggested), and the colour choice is spot vs CMYK
 * process: spot for up to `maxSpotColors` flat colours, process above that
 * or for gradients, fades and photos.
 */
export function recommendMethod(art, options = DEFAULT_OPTIONS, rules = PREFLIGHT_RULES) {
  const max = rules.colorModes.maxSpotColors;
  const reasons = [];
  let colorMode;
  const sepInks = art.separations?.colorInks.length ?? 0;
  if (sepInks && sepInks <= max) {
    colorMode = 'spot';
    reasons.push(`Your file is separated into ${sepInks} spot ink${sepInks === 1 ? '' : 's'} (${max} or fewer), so it prints with those exact inks.`);
  } else if (sepInks > max) {
    colorMode = 'process';
    reasons.push(`Your file has ${sepInks} spot inks. More than ${max} spot colours should be printed as CMYK process, with each Pantone matched as closely as CMYK allows.`);
  } else if (art.hasGradients) {
    colorMode = 'process';
    reasons.push('The art has gradients, fades or photo detail, which need CMYK process colour.');
  } else if (art.colors > max) {
    colorMode = 'process';
    reasons.push(`The art uses about ${art.colors} colours. More than ${max} spot colours should be printed as CMYK process.`);
  } else {
    colorMode = 'spot';
    reasons.push(`The art uses ${art.colors} flat colour${art.colors === 1 ? '' : 's'} (${max} or fewer), so spot colours give the cleanest, most consistent result. Specify each as a Pantone Solid Coated swatch.`);
    if (art.background && art.background !== 'transparent' && !art.contentSize.fullBleed) {
      reasons.push('The plain background around the graphic is counted separately: leave it as bare wood, or pick a stocked background colour.');
    }
  }
  reasons.push('Printed as a digital heat transfer, the way most deck art is best reproduced.');
  const extras = options.extras ?? {};
  const screenExtras = Object.values(EXTRAS).filter((e) => e.needsScreen && extras[e.id]);
  const notes = [];
  if (screenExtras.length) {
    notes.push(`${screenExtras.map((e) => e.name).join(' and ')} ${screenExtras.length === 1 ? 'needs' : 'need'} a screen-printed layer combined with the print. Expect bigger minimums and extra cost. A rep confirms it.`);
  }
  return { method: rules.methods.recommend, colorMode, colorModeName: COLOR_MODES[colorMode].name, reasons, notes, combined: screenExtras.length > 0 };
}

function colorModeCheck(mode, art, rules) {
  const max = rules.colorModes.maxSpotColors;
  const base = { id: 'color-count', title: `Colours: ${COLOR_MODES[mode].name}`, source: 'Printing 101, Artwork Info' };
  if (mode === 'spot') {
    if (art.separations?.colorInks.length) {
      const n = art.separations.colorInks.length;
      if (n > max) return { ...base, status: 'warn', detail: `${n} spot inks. More than ${max} spot colours should go to CMYK process.`, fix: `Reduce to ${max} inks, or switch to CMYK process.` };
      return { ...base, status: 'pass', detail: `${n} spot ink${n === 1 ? '' : 's'}, separated in your file.` };
    }
    if (art.hasGradients) return { ...base, status: 'fail', detail: 'Spot colours are flat, so gradients, fades and shading can\'t be printed with them.', fix: 'Switch to CMYK process, or redraw the art in flat colours.' };
    if (art.colors > max) return { ...base, status: 'warn', detail: `About ${art.colors} colours found. More than ${max} spot colours should go to CMYK process.`, fix: `Reduce to ${max} colours, or switch to CMYK process.` };
    return { ...base, status: 'pass', detail: `${art.colors} flat colour${art.colors === 1 ? '' : 's'}. Name each as a Pantone Solid Coated swatch, or it will be converted to the closest one.` };
  }
  if (!art.hasGradients && art.colors <= max) {
    return { ...base, status: 'info', detail: `Only ${art.colors} flat colour${art.colors === 1 ? '' : 's'}: spot colours would give cleaner, more consistent colour.` };
  }
  return { ...base, status: 'pass', detail: 'CMYK process handles any number of colours, gradients and photos.' };
}

function methodChecks(method, art, options, rules) {
  const m = rules.methods;
  const out = [];
  const base = { id: 'method-fit', title: `Works with ${PRINT_METHODS[method].name.toLowerCase()}`, source: 'Deck Printing Options' };
  if (method === 'directScreen') {
    if (art.contentSize.fullBleed || art.contentSize.length > m.directScreenMax.length || art.contentSize.width > m.directScreenMax.width) {
      out.push({ ...base, status: 'fail', detail: `Direct screen prints are limited to ${m.directScreenMax.width}" x ${m.directScreenMax.length}" between the truck holes. This art covers ${art.contentSize.width.toFixed(1)}" x ${art.contentSize.length.toFixed(1)}".`, fix: 'Use a digital heat transfer for full-deck art.' });
    } else if (art.colors > m.directScreenMaxColors || art.hasGradients) {
      out.push({ ...base, status: 'warn', detail: 'Direct screen works best for one or two solid colours without fine detail.', fix: 'Simplify to 1-2 solid colours or use a digital heat transfer.' });
    } else out.push({ ...base, status: 'pass', detail: 'Small, simple graphic that suits direct screen.' });
  } else if (method === 'screenTransfer') {
    if (art.hasGradients) {
      out.push({ ...base, status: 'fail', detail: 'Screen printing can\'t reproduce gradients, fades, shading or photos.', fix: 'Use a digital heat transfer, or redraw the art in solid colours.' });
    } else if (art.colors > m.screenTransferBestColors) {
      out.push({ ...base, status: 'warn', detail: `${art.colors} colours means ${art.colors} screens and setup fees. Screen works best with 1-2 solid colours.`, fix: 'Reduce colours, or use a digital heat transfer.' });
    } else out.push({ ...base, status: 'pass', detail: `${art.colors} solid colour${art.colors === 1 ? '' : 's'}, which suits a screen-printed transfer.` });
  } else {
    out.push({ ...base, status: 'pass', detail: 'Digital handles any number of colours, gradients and photos.' });
  }
  if (options.quantity < m.orderMinimum) {
    out.push({ id: 'quantity', title: 'Order quantity', status: 'info', source: 'Skateboard Manufacturing', detail: `Production orders start at ${m.orderMinimum} decks. A one-off sample deck is available.` });
  }
  return out;
}

function optionChecks(method, art, options) {
  const out = [];
  const extras = options.extras ?? {};
  const screenExtras = Object.values(EXTRAS).filter((e) => e.needsScreen && extras[e.id]);
  if (screenExtras.length && method === 'digital') {
    out.push({ id: 'extras', title: 'Specialty inks and foil', status: 'warn', source: 'Artwork Info, Skateboard Manufacturing', detail: `${screenExtras.map((e) => e.name).join(' and ')} can't be printed digitally, so they're added as a screen-printed layer. That combines methods, with bigger minimums and extra cost.`, fix: 'A rep confirms this before production. Put the specialty colour on its own layer in your file.' });
  }
  if (extras.woodBurn) out.push({ id: 'wood-burn', title: 'Wood burn', status: 'info', source: 'Skateboard Manufacturing', detail: 'Wood burn is arranged through a rep.' });
  if (options.veneer && options.veneer !== 'maple') out.push({ id: 'veneer', title: 'Veneer', status: 'info', source: 'Skateboard Manufacturing', detail: 'Coloured veneers and bamboo are available through a rep.' });
  if (options.background && options.background !== 'none') {
    const bg = BACKGROUNDS[options.background]?.name ?? options.background;
    if (art.contentSize.fullBleed && options.finish === 'regular') {
      out.push({ id: 'background', title: `Background colour: ${bg}`, status: 'warn', source: 'Skateboard Manufacturing', detail: 'The artwork covers the whole deck with a white underlay, so the background colour won\'t show.', fix: 'Use a background colour with a small graphic, or choose the Transparent or Knockout finish.' });
    } else {
      out.push({ id: 'background', title: `Background colour: ${bg}`, status: 'pass', detail: 'The stocked background colour shows wherever the artwork is empty.', source: 'Skateboard Manufacturing' });
    }
  }
  return out;
}

function finishCheck(method, options, art) {
  const base = { id: 'finish', title: `Finish: ${FINISHES[options.finish].name}`, source: 'Skateboard Manufacturing, print options' };
  if (options.finish === 'knockout' && Array.isArray(art?.background)) {
    return { ...base, status: method === 'digital' ? 'warn' : 'info', detail: `The plain background colour in your file (#${art.background.map((v) => v.toString(16).padStart(2, '0')).join('')}) is treated as bare wood.${method === 'digital' ? ' Knockout is usually screen printed with high minimums; digital knockout has limitations.' : ''}`, fix: 'For exact control, export the art with a transparent background.' };
  }
  if (options.finish === 'knockout' && method === 'digital') {
    return { ...base, status: 'warn', detail: 'Knockout is usually screen printed with high minimums. Digital knockout is possible but has many limitations.', fix: 'Confirm with a rep, or use the Regular or Transparent finish.' };
  }
  if (options.finish === 'transparent') {
    return { ...base, status: 'info', detail: 'Wood grain shows through light colours and white prints as bare wood. Preview the proof with the wood grain on.', fix: 'To simulate it yourself, set the art to Multiply over a maple texture.' };
  }
  return { ...base, status: 'pass', detail: FINISHES[options.finish].summary };
}

// ---- helpers --------------------------------------------------------------

function sampleLuma(img, luma, x, y) {
  const xi = Math.min(img.width - 1, Math.max(0, Math.round(x)));
  const yi = Math.min(img.height - 1, Math.max(0, Math.round(y)));
  return luma[yi * img.width + xi];
}

const gridCache = new Map();
/** Coarse signed-distance grid to the deck edge, cached per shape. */
export function distanceGrid(shape, cell = 0.0625) {
  const key = shape.id + JSON.stringify(shape.profile ?? shape.outline) + shape.width + shape.length + cell;
  if (gridCache.has(key)) return gridCache.get(key);
  const poly = outlinePolygon(shape, 100);
  const margin = 1;
  const w = shape.width + 2 * margin, l = shape.length + 2 * margin;
  const cols = Math.ceil(w / cell), rows = Math.ceil(l / cell);
  const vals = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      vals[r * cols + c] = signedDistanceToEdge(shape, -w / 2 + (c + 0.5) * cell, -l / 2 + (r + 0.5) * cell, poly);
    }
  }
  const grid = {
    lookup(x, y) {
      const c = Math.floor((x + w / 2) / cell), r = Math.floor((y + l / 2) / cell);
      if (c < 0 || r < 0 || c >= cols || r >= rows) return -margin;
      return vals[r * cols + c];
    },
  };
  gridCache.set(key, grid);
  return grid;
}

/**
 * Top print review. [PD] Top prints are direct screen printed: small 1-2
 * colour graphics, at most 14" x 7.5" between the truck holes.
 * The top art is fitted inside that box, centered on the deck.
 */
export function runTopPrintPreflight({ meta, analysis }, rules = PREFLIGHT_RULES) {
  const m = rules.methods;
  const box = m.directScreenMax;
  const k = Math.min(box.width / meta.pixelWidth, box.length / meta.pixelHeight);
  const dpi = 1 / k;
  const checks = [];
  const base = { source: 'Deck Printing Options' };
  checks.push(
    dpi >= rules.resolution.passDpi || meta.vector
      ? { ...base, id: 'top-resolution', title: 'Top print resolution', status: 'pass', detail: meta.vector ? 'Vector art.' : `${Math.round(dpi)} dpi at print size.` }
      : { ...base, id: 'top-resolution', title: 'Top print resolution', status: dpi >= rules.resolution.failDpi ? 'warn' : 'fail', detail: `${Math.round(dpi)} dpi at print size.`, fix: 'Upload vector art or a 300 dpi file.' },
  );
  const pal = palette(analysis, rules.complexity.paletteTolerance, rules.complexity.paletteCoverage);
  const bounds = contentBounds(analysis);
  const colors = Math.max(1, pal.count - (bounds.background && bounds.background !== 'transparent' ? 1 : 0));
  const grad = gradientShare(analysis) > rules.complexity.gradientShare;
  checks.push(
    grad
      ? { ...base, id: 'top-colors', title: 'Top print colours', status: 'fail', detail: 'Top prints are screen printed, so gradients, shading and photos can\'t be reproduced.', fix: 'Use 1-2 flat colours.' }
      : colors > m.directScreenMaxColors
        ? { ...base, id: 'top-colors', title: 'Top print colours', status: 'warn', detail: `About ${colors} colours. Top prints work best with 1-2 solid colours.`, fix: 'Reduce to 1-2 flat colours.' }
        : { ...base, id: 'top-colors', title: 'Top print colours', status: 'pass', detail: `${colors} solid colour${colors === 1 ? '' : 's'}.` },
  );
  checks.push({ ...base, id: 'top-size', title: 'Top print size', status: 'info', detail: `Fitted inside the ${box.width}" x ${box.length}" area between the truck holes (${(meta.pixelWidth * k).toFixed(1)}" x ${(meta.pixelHeight * k).toFixed(1)}").` });
  return { checks, box, inchesPerPixel: k, artWidth: meta.pixelWidth * k, artLength: meta.pixelHeight * k };
}
