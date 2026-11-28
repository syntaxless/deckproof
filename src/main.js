import { SHAPES, getShape, outlinePolygon } from './config/shapes.js';
import { PRINT_METHODS, FINISHES, PREFLIGHT_RULES } from './config/preflight-rules.js';
import { decodeArtwork, rotateArtwork, guessMime } from './analysis/decode.js';
import { runPreflight } from './analysis/preflight.js';
import { computePlacement } from './analysis/placement.js';
import { DeckViewer } from './render/viewer.js';
import { composeBottom, composeTop } from './render/textures.js';
import { drawFlatProof } from './ui/flatProof.js';
import { renderReport } from './ui/report.js';
import { goodSample, logoSample, problemSample } from './ui/samples.js';

const $ = (s) => document.querySelector(s);
const state = {
  shape: SHAPES[0],
  art: null, // decoded artwork
  report: null,
  options: { fit: 'cover', finish: 'regular', method: 'auto', quantity: 25, specialInks: false, exactPantone: false },
  tab: '3d',
};

const viewer = new DeckViewer($('#viewer'));
window.__deckProof = { state, viewer }; // handy for debugging and tests

// ---- Shape picker -----------------------------------------------------------
function shapeIcon(shape) {
  const pts = outlinePolygon(shape, 40);
  const pad = 0.4;
  const w = shape.width + pad * 2;
  const h = shape.length + pad * 2;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + w / 2).toFixed(2)} ${(h / 2 - y).toFixed(2)}`).join(' ') + 'Z';
  return `<svg viewBox="0 0 ${w} ${h}"><path d="${d}"/></svg>`;
}
$('#shapes').innerHTML = SHAPES.map(
  (s) => `<button class="shape" data-shape="${s.id}" title="${s.name}">${shapeIcon(s)}<span>${s.name}</span><small>${s.family}</small></button>`,
).join('');
$('#shapes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-shape]');
  if (b) selectShape(b.dataset.shape);
});

function selectShape(id) {
  state.shape = getShape(id);
  document.querySelectorAll('.shape').forEach((b) => b.classList.toggle('active', b.dataset.shape === id));
  const s = state.shape;
  $('#shape-spec').innerHTML =
    `<b>${s.name}</b> · ${s.width}" x ${s.length}" · wheelbase ${s.wheelbase}"<br>` +
    `Nose ${s.nose}" · tail ${s.tail}" · ${s.concaveName} concave · ${s.plies}-ply maple<br>` +
    `Artwork size (full bleed): <b>${s.bleed.width}" x ${s.bleed.length}"</b> = ${s.bleed.width * 300} x ${s.bleed.length * 300} px at 300 dpi`;
  viewer.setShape(s);
  refresh();
}

// ---- Options --------------------------------------------------------------
$('#finish').innerHTML = Object.values(FINISHES).map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
$('#method').innerHTML =
  '<option value="auto">Recommend for me</option>' +
  Object.values(PRINT_METHODS).map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
const bind = (sel, key, parse = (v) => v, prop = 'value') =>
  $(sel).addEventListener('change', (e) => {
    state.options[key] = parse(e.target[prop]);
    refresh();
  });
bind('#fit', 'fit');
bind('#finish', 'finish');
bind('#method', 'method');
bind('#quantity', 'quantity', (v) => Math.max(1, Number(v) || 1));
bind('#special', 'specialInks', Boolean, 'checked');
bind('#pantone', 'exactPantone', Boolean, 'checked');
$('#grip').addEventListener('change', () => updateTop());
$('#trucks').addEventListener('change', (e) => viewer.setTrucks(e.target.checked));

// ---- Tabs and views -------------------------------------------------------
document.querySelectorAll('[data-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    state.tab = b.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    $('#viewer').hidden = state.tab !== '3d';
    $('#views').style.visibility = state.tab === '3d' ? 'visible' : 'hidden';
    $('#flat').hidden = state.tab !== 'flat';
    if (state.tab === '3d') viewer.resize();
    drawFlat();
  }),
);
document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => {
    viewer.setView(b.dataset.view);
    document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
  }),
);

// ---- Upload -----------------------------------------------------------------
const dz = $('#dropzone');
$('#file').addEventListener('change', (e) => e.target.files[0] && loadFile(e.target.files[0]));
['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
dz.addEventListener('drop', (e) => e.dataTransfer.files[0] && loadFile(e.dataTransfer.files[0]));
document.querySelectorAll('[data-sample]').forEach((b) =>
  b.addEventListener('click', async () => {
    const make = { good: goodSample, logo: logoSample, problem: () => problemSample(state.shape.id) }[b.dataset.sample];
    loadFile(await make());
  }),
);
$('#rotate').addEventListener('click', () => {
  if (!state.art) return;
  state.art = rotateArtwork(state.art);
  showFileInfo();
  refresh();
});

async function loadFile(file) {
  const mime = file.type || guessMime(file.name);
  const ext = file.name.split('.').pop().toLowerCase();
  $('#report').innerHTML = '<h2>Artwork review</h2><p class="busy">Checking artwork…</p>';
  if (['ai', 'eps', 'pdf', 'psd'].includes(ext) || ['application/pdf', 'application/postscript'].includes(mime)) {
    $('#report').innerHTML = `<h2>Artwork review</h2><div class="verdict warn"><h3>Can't preview this file yet</h3>
      <p>${ext.toUpperCase()} files can't be previewed in the browser yet. Vector files are great for screen printing, so keep it for production,
      and upload a 300 dpi TIFF, JPEG or PNG export (or an SVG) to see your proof.</p></div>`;
    return;
  }
  try {
    state.art = await decodeArtwork(file);
  } catch (err) {
    console.error(err);
    $('#report').innerHTML = `<h2>Artwork review</h2><div class="verdict fail"><h3>Couldn't read this file</h3><p>${err.message || err}</p></div>`;
    return;
  }
  showFileInfo();
  $('#empty').hidden = true;
  $('#download-proof').disabled = false;
  refresh();
}

function showFileInfo() {
  const m = state.art.meta;
  $('#file-info').hidden = false;
  $('#file-info').textContent = `${m.fileName} · ${m.pixelWidth} x ${m.pixelHeight} px · ${m.colorSpace.toUpperCase()} · ${(m.bytes / 1048576).toFixed(1)} MB`;
  $('#rotate').hidden = false;
}

// ---- Render + review --------------------------------------------------------
let pending = 0;
function refresh() {
  updateTop();
  const art = state.art;
  const placement = art
    ? computePlacement(art.meta.pixelWidth, art.meta.pixelHeight, state.shape, state.options.fit)
    : computePlacement(state.shape.bleed.width, state.shape.bleed.length, state.shape);
  state.placement = placement;
  viewer.setBottomTexture(composeBottom({ art: art?.texture, shape: state.shape, placement, finish: state.options.finish }));
  if (!art) return;
  const ticket = ++pending;
  // Let the 3D proof paint before the heavier analysis runs.
  setTimeout(() => {
    if (ticket !== pending) return;
    const t0 = performance.now();
    state.report = runPreflight({ ...art, shape: state.shape, options: state.options });
    state.report.ms = Math.round(performance.now() - t0);
    renderReport($('#report'), state.report, { shape: state.shape, options: state.options, meta: art.meta });
    drawFlat();
  }, 30);
}

function updateTop() {
  viewer.setTopTexture(composeTop({ shape: state.shape, mode: $('#grip').checked ? 'grip' : 'wood' }));
}

function drawFlat() {
  if (state.tab !== 'flat') return;
  drawFlatProof($('#flat-canvas'), {
    art: state.art?.texture,
    shape: state.shape,
    placement: state.placement,
    finish: state.options.finish,
    report: state.report,
    method: state.report?.recommendation.chosen,
  });
}

// ---- Download ---------------------------------------------------------------
$('#download-proof').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = `proof-${state.shape.id}.png`;
  a.href = viewer.snapshot();
  a.click();
});

selectShape(SHAPES[1].id);
console.info('Preflight rules loaded', PREFLIGHT_RULES);
