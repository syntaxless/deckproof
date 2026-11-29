import { SHAPES, SHAPE_FAMILIES, CONCAVES, getShape, outlinePolygon, addPrivateShapes } from './config/shapes.js';
import { unlockShapes, normalizeCode } from './config/privateShapes.js';
import { PRINT_METHODS, FINISHES, BACKGROUNDS, VENEERS, EXTRAS, TOP_OPTIONS, COLOR_MODES, PREFLIGHT_RULES } from './config/preflight-rules.js';
import { ORDER_CONFIG } from './config/orders.js';
import { currentBrand } from './config/brands.js';
import { decodeArtwork, rotateArtwork, guessMime } from './analysis/decode.js';
import { runPreflight, runTopPrintPreflight, DEFAULT_OPTIONS } from './analysis/preflight.js';
import { computePlacement } from './analysis/placement.js';
import { DeckViewer } from './render/viewer.js';
import { composeBottom, composeTop } from './render/textures.js';
import { drawFlatProof } from './ui/flatProof.js';
import { renderReport } from './ui/report.js';
import { goodSample, logoSample, problemSample } from './ui/samples.js';
import { submitOrder } from './order/submit.js';
import { validateCustomer } from './order/orderPackage.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const state = {
  shapeId: 'std-8',
  concave: null,
  plies: null,
  shape: getShape('std-8'),
  family: 'Standard',
  art: null,
  topArt: null,
  top: 'grip',
  report: null,
  topReport: null,
  options: structuredClone(DEFAULT_OPTIONS),
  tab: '3d',
};

const viewer = new DeckViewer($('#viewer'));
// Brand settings: upload limit and the rep list on the order form.
PREFLIGHT_RULES.files.maxBytes = currentBrand().maxUploadMB * 1024 * 1024;
$('#rep-select').innerHTML = ['<option value="">Not sure / no rep yet</option>', ...currentBrand().reps.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`)].join('');
$('#guide-link').href = `guide.html${location.search}`;
viewer.onUserSpin = () => document.querySelectorAll('[data-view]').forEach((x) => x.classList.remove('active'));
window.__deckProof = { state, viewer }; // handy for debugging and tests

// ---- Deck picker --------------------------------------------------------------
function shapeIcon(shape) {
  const pts = outlinePolygon(shape, 40);
  const pad = 0.4;
  const w = shape.width + pad * 2;
  const h = shape.length + pad * 2;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + w / 2).toFixed(2)} ${(h / 2 - y).toFixed(2)}`).join(' ') + 'Z';
  return `<svg viewBox="0 0 ${w} ${h}"><path d="${d}"/></svg>`;
}
function renderFamilies() {
  $('#families').innerHTML = SHAPE_FAMILIES.map(
    (f) => `<button data-family="${f}" class="${f === state.family ? 'active' : ''}">${f}</button>`,
  ).join('');
  $('#shapes').innerHTML = SHAPES.filter((s) => s.family === state.family)
    .map((s) => `<button class="shape ${s.id === state.shapeId ? 'active' : ''}" data-shape="${s.id}" title="${esc(s.name)}">${shapeIcon(s)}<span>${esc(s.name.replace(` ${s.family}`, ''))}</span></button>`)
    .join('');
}
$('#families').addEventListener('click', (e) => {
  const b = e.target.closest('[data-family]');
  if (!b) return;
  state.family = b.dataset.family;
  renderFamilies();
  const first = SHAPES.find((s) => s.family === state.family);
  if (first && !SHAPES.some((s) => s.family === state.family && s.id === state.shapeId)) selectShape(first.id);
});
$('#shapes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-shape]');
  if (b) selectShape(b.dataset.shape);
});
// ---- Private shape codes -------------------------------------------------------
const CODES_KEY = 'deckproof.shapeCodes';
const savedCodes = () => { try { return JSON.parse(localStorage.getItem(CODES_KEY) ?? '[]'); } catch { return []; } };
async function tryCode(code, { quiet = false } = {}) {
  const msg = $('#shape-code-msg');
  const payload = await unlockShapes(code);
  if (!payload) {
    if (!quiet) { msg.hidden = false; msg.textContent = "That code didn't match any shapes. Check it with your rep."; }
    return false;
  }
  const added = addPrivateShapes(payload.shapes ?? []);
  try { localStorage.setItem(CODES_KEY, JSON.stringify([...new Set([...savedCodes(), normalizeCode(code)])])); } catch { /* private mode */ }
  if (!quiet) {
    msg.hidden = false;
    msg.textContent = `Unlocked ${payload.label ?? 'your shapes'}: ${(payload.shapes ?? []).length} shape${(payload.shapes ?? []).length === 1 ? '' : 's'}.`;
    if (added[0]) selectShape(added[0].id);
  } else renderFamilies();
  return true;
}
$('#shape-code').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#shape-code-input').value;
  if (code.trim()) tryCode(code);
});
for (const code of savedCodes()) tryCode(code, { quiet: true });

$('#concave').addEventListener('change', (e) => { state.concave = e.target.value; selectShape(state.shapeId); });
$('#plies').addEventListener('change', (e) => { state.plies = Number(e.target.value); selectShape(state.shapeId); });

function selectShape(id) {
  if (id !== state.shapeId) { state.concave = null; state.plies = null; }
  state.shapeId = id;
  const s = (state.shape = getShape(id, state.concave, state.plies));
  state.family = s.family;
  renderFamilies();
  $('#concave').innerHTML = s.concaves.map((c) => `<option value="${c}" ${c === s.concaveId ? 'selected' : ''}>${CONCAVES[c].name}</option>`).join('');
  $('#plies').innerHTML = s.plies.map((p) => `<option value="${p}" ${p === s.plyCount ? 'selected' : ''}>${p}-ply</option>`).join('');
  $('#shape-spec').innerHTML =
    `<b>${esc(s.name)}</b> · ${s.width}" x ${s.length}" · wheelbase ${s.wheelbase}"<br>` +
    `${esc(CONCAVES[s.concaveId].about)}<br>` +
    `Artboard: <b>${s.bleed.width}" x ${s.bleed.length}"</b> (${Math.round(s.bleed.width * 300)} x ${Math.round(s.bleed.length * 300)} px at 300 dpi) · template: ${esc(s.template)}`;
  $('#estimate-note').textContent = s.estimated ? 'Deck dimensions are estimates until the factory templates are traced in.' : '';
  viewer.setShape(s);
  viewer.setPlyColors(VENEERS[state.options.veneer].plyColors);
  refresh();
}

// ---- Print options ------------------------------------------------------------
$('#finish').innerHTML = Object.values(FINISHES).map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
$('#veneer').innerHTML = Object.values(VENEERS).map((v) => `<option value="${v.id}">${v.name}${v.rep ? ' (through a rep)' : ''}</option>`).join('');
$('#method').innerHTML = Object.values(PRINT_METHODS).map((m) => `<option value="${m.id}">${m.name}${m.id === 'digital' ? ' (standard)' : ''}</option>`).join('');
$('#backgrounds').innerHTML = Object.values(BACKGROUNDS)
  .map((b) => `<button type="button" data-bg="${b.id}" title="${esc(b.name)}" class="${b.hex ? '' : 'none'} ${b.id === state.options.background ? 'active' : ''}" style="${b.hex ? `background:${b.hex}` : ''}"></button>`)
  .join('');
$('#extras').innerHTML = Object.values(EXTRAS).map((x) => `<label><input type="checkbox" data-extra="${x.id}" /> ${x.name}</label>`).join('');
$('#top-options').innerHTML = Object.values(TOP_OPTIONS).map((t) => `<label><input type="radio" name="top" value="${t.id}" ${t.id === state.top ? 'checked' : ''} /> ${t.name}</label>`).join('');

const bind = (sel, key, parse = (v) => v) =>
  $(sel).addEventListener('change', (e) => { state.options[key] = parse(e.target.value); refresh(); });
bind('#fit', 'fit');
bind('#finish', 'finish');
bind('#colorMode', 'colorMode');
bind('#quantity', 'quantity', (v) => Math.max(1, Number(v) || 1));
$('#veneer').addEventListener('change', (e) => { state.options.veneer = e.target.value; viewer.setPlyColors(VENEERS[e.target.value].plyColors); refresh(); });
$('#method').addEventListener('change', (e) => { state.options.method = e.target.value; showMethodNotes(); refresh(); });
$('#backgrounds').addEventListener('click', (e) => {
  const b = e.target.closest('[data-bg]');
  if (!b) return;
  state.options.background = b.dataset.bg;
  document.querySelectorAll('[data-bg]').forEach((x) => x.classList.toggle('active', x === b));
  refresh();
});
$('#extras').addEventListener('change', (e) => { state.options.extras[e.target.dataset.extra] = e.target.checked; refresh(); });
$('#top-options').addEventListener('change', (e) => {
  state.top = e.target.value;
  $('#top-drop').hidden = state.top !== 'topPrint';
  $('#top-info').hidden = state.top !== 'topPrint' || !state.topArt;
  updateTop();
  if (state.top === 'topPrint') setView('top');
  renderAll();
});
$('#trucks').addEventListener('change', (e) => viewer.setTrucks(e.target.checked));
function showMethodNotes() {
  const m = PRINT_METHODS[state.options.method];
  $('#method-notes').innerHTML = `${esc(m.summary)}<br><b>Limits:</b> ${m.limits.map(esc).join(' · ')}`;
}
showMethodNotes();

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
    viewer.setView(b.dataset.view, { animate: true });
    document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
  }),
);

// ---- Uploads ------------------------------------------------------------------
const wireDrop = (zone, input, handler) => {
  input.addEventListener('change', (e) => e.target.files[0] && handler(e.target.files[0]));
  ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.remove('drag'); }));
  zone.addEventListener('drop', (e) => e.dataTransfer.files[0] && handler(e.dataTransfer.files[0]));
};
wireDrop($('#dropzone'), $('#file'), loadFile);
wireDrop($('#top-drop'), $('#top-file'), loadTopFile);
document.querySelectorAll('[data-sample]').forEach((b) =>
  b.addEventListener('click', async () => {
    const make = { good: goodSample, logo: logoSample, problem: () => problemSample(state.shapeId) }[b.dataset.sample];
    loadFile(await make());
  }),
);
$('#rotate').addEventListener('click', () => {
  if (!state.art) return;
  state.art = rotateArtwork(state.art);
  showFileInfo();
  refresh();
});

const NO_PREVIEW = ['eps'];
async function readArtwork(file, target) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (NO_PREVIEW.includes(ext)) {
    target.innerHTML = `<h2>Artwork review</h2><div class="verdict warn"><h3>Can't preview EPS files</h3>
      <p>EPS can't be opened in the browser. Save it from Illustrator as PDF/X-4 (or an .ai with PDF compatibility on) and upload that instead.</p></div>`;
    return null;
  }
  try {
    const decoded = await decodeArtwork(file);
    decoded.file = file;
    return decoded;
  } catch (err) {
    console.error(err);
    target.innerHTML = `<h2>Artwork review</h2><div class="verdict fail"><h3>Couldn't read this file</h3><p>${esc(err.message || err)}</p></div>`;
    return null;
  }
}

async function loadFile(file) {
  $('#report').innerHTML = '<h2>Artwork review</h2><p class="busy">Checking artwork…</p>';
  const art = await readArtwork(file, $('#report'));
  if (!art) return;
  state.art = art;
  showFileInfo();
  $('#empty').hidden = true;
  $('#download-proof').disabled = false;
  $('#order-open').disabled = false;
  refresh();
  // One-column layout: bring the proof into view once the art is in.
  if (matchMedia('(max-width: 1100px)').matches) $('.stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadTopFile(file) {
  const art = await readArtwork(file, $('#top-info'));
  $('#top-info').hidden = false;
  if (!art) return;
  state.topArt = art;
  state.topReport = runTopPrintPreflight(art);
  $('#top-info').textContent = `${art.meta.fileName} · ${art.meta.pixelWidth} x ${art.meta.pixelHeight} px`;
  updateTop();
  setView('top');
  renderAll();
}

function showFileInfo() {
  const m = state.art.meta;
  $('#file-info').hidden = false;
  $('#art-tools').hidden = false;
  const size = m.pageInches ? `${m.pageInches.width.toFixed(2)}" x ${m.pageInches.height.toFixed(2)}" page` : `${m.pixelWidth} x ${m.pixelHeight} px`;
  const inks = m.separations ? ` · ${m.separations.inks.length} ink${m.separations.inks.length === 1 ? '' : 's'}` : '';
  $('#file-info').textContent = `${m.fileName} · ${m.format ? `${m.format} · ` : ''}${size} · ${m.colorSpace.toUpperCase()}${inks} · ${(m.bytes / 1048576).toFixed(1)} MB`;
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
  viewer.setBottomTexture(composeBottom(bottomArgs(placement)));
  if (!art) return;
  const ticket = ++pending;
  // Let the 3D proof paint before the heavier analysis runs.
  setTimeout(() => {
    if (ticket !== pending) return;
    const t0 = performance.now();
    state.report = runPreflight({ ...art, shape: state.shape, options: state.options });
    state.report.ms = Math.round(performance.now() - t0);
    // The knockout preview depends on the detected background colour.
    if (state.options.finish === 'knockout') viewer.setBottomTexture(composeBottom(bottomArgs()));
    renderAll();
  }, 30);
}

function bottomArgs(placement = state.placement, height) {
  const bg = state.report?.stats.background;
  return {
    art: state.art?.texture,
    shape: state.shape,
    placement,
    finish: state.options.finish,
    background: BACKGROUNDS[state.options.background]?.hex,
    knockoutColor: state.options.finish === 'knockout' && Array.isArray(bg) ? bg : null,
    ...(height ? { height } : {}),
  };
}

function setView(name) {
  viewer.setView(name);
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x.dataset.view === name));
}

function renderAll() {
  if (!state.report) return;
  renderReport($('#report'), state.report, {
    shape: state.shape,
    options: state.options,
    top: state.top,
    topReport: state.top === 'topPrint' ? state.topReport : null,
  });
  drawFlat();
}

function updateTop() {
  const topPlacement = state.topReport && { artWidth: state.topReport.artWidth, artLength: state.topReport.artLength };
  viewer.setTopTexture(composeTop({ shape: state.shape, mode: state.top, topArt: state.topArt?.texture, topPlacement }));
}

function drawFlat() {
  if (state.tab !== 'flat') return;
  drawFlatProof($('#flat-canvas'), { ...bottomArgs(), report: state.report, method: state.options.method });
}

// ---- Proof images -----------------------------------------------------------
function captureProofs() {
  const prevTab = state.tab;
  const proofs = [];
  for (const view of ['bottom', 'angle', 'top']) {
    setView(view);
    proofs.push({ name: `proof-${view === 'bottom' ? 'graphic' : view}.png`, dataUrl: viewer.snapshot() });
  }
  setView('bottom');
  const flat = document.createElement('canvas');
  drawFlatProof(flat, { ...bottomArgs(), report: state.report, method: state.options.method });
  proofs.push({ name: 'proof-flat-template.png', dataUrl: flat.toDataURL('image/png') });
  state.tab = prevTab;
  return proofs;
}

$('#download-proof').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = `proof-${state.shape.id}.png`;
  a.href = viewer.snapshot();
  a.click();
});

// ---- Orders -------------------------------------------------------------------
const dialog = $('#order-dialog');
$('#order-open').addEventListener('click', () => {
  if (!state.report) return;
  const r = state.report;
  const rec = r.recommendation;
  $('#order-summary').innerHTML =
    `<b>${esc(state.shape.name)}</b>, ${esc(state.shape.concaveName)} concave, ${state.shape.plyCount}-ply · ` +
    `${esc(PRINT_METHODS[state.options.method].name)}, ${esc(COLOR_MODES[rec.chosenColorMode].name)}, ${esc(FINISHES[state.options.finish].name)} finish · ` +
    `<b>${state.options.quantity}</b> deck${state.options.quantity === 1 ? '' : 's'}<br>` +
    `Review: <b>${r.status === 'fail' ? 'Not print ready' : r.status === 'warn' ? 'Print ready with warnings' : 'Print ready'}</b>` +
    (r.status === 'fail' ? '. You can still submit, and a rep will contact you about the issues.' : '');
  $('#order-form').hidden = false;
  $('#order-done').hidden = true;
  $('#order-error').hidden = true;
  dialog.showModal();
});
$('#order-cancel').addEventListener('click', () => dialog.close());
$('#order-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const customer = Object.fromEntries(['name', 'email', 'company', 'phone', 'website', 'rep', 'notes'].map((k) => [k, (fd.get(k) ?? '').toString().trim()]));
  const errors = validateCustomer(customer);
  if (Object.keys(errors).length || !fd.get('approve')) {
    $('#order-error').hidden = false;
    $('#order-error').textContent = Object.values(errors)[0] ?? 'Please approve the proof to continue.';
    return;
  }
  $('#order-submit').disabled = true;
  try {
    const s = state.shape;
    const r = state.report;
    const result = await submitOrder({
      brand: currentBrand().id,
      customer,
      deck: { shapeId: s.id, shapeName: s.name, template: s.template, concave: s.concaveName, plies: s.plyCount, width: s.width, length: s.length, wheelbase: s.wheelbase, dimensionsEstimated: !!s.estimated },
      print: {
        method: state.options.method,
        colorMode: r.recommendation.chosenColorMode,
        recommendedColorMode: r.recommendation.colorMode,
        finish: state.options.finish,
        background: state.options.background,
        veneer: state.options.veneer,
        extras: Object.keys(state.options.extras).filter((k) => state.options.extras[k]),
        top: state.top,
        fit: state.options.fit,
        quantity: state.options.quantity,
        palette: r.stats.palette.map((c) => c.hex),
        dpi: Math.round(r.stats.dpi),
      },
      review: {
        status: r.status,
        printReady: r.printReady,
        checks: r.checks.map(({ id, status, title, detail }) => ({ id, status, title, detail })),
        topPrint: state.top === 'topPrint' ? state.topReport?.checks.map(({ id, status, title, detail }) => ({ id, status, title, detail })) : undefined,
      },
      files: {
        artwork: { name: state.art.file.name, bytes: new Uint8Array(await state.art.file.arrayBuffer()) },
        topArtwork: state.top === 'topPrint' && state.topArt ? { name: state.topArt.file.name, bytes: new Uint8Array(await state.topArt.file.arrayBuffer()) } : undefined,
        proofs: captureProofs(),
      },
    });
    $('#order-form').hidden = true;
    $('#order-done').hidden = false;
    $('#order-done').innerHTML =
      result.mode === 'sent'
        ? `<h2>Order sent</h2><p>Reference: <b>${esc(result.reference ?? 'pending')}</b>. ${esc(ORDER_CONFIG.contactNote.replace('{aRep}', currentBrand().aRep))}</p><div class="dialog-actions"><button class="primary" id="order-close">Done</button></div>`
        : `<h2>Order package ready</h2><p>Online ordering isn't connected yet, so your order package (<b>${esc(result.fileName)}</b>) has been downloaded. It holds your artwork, proofs, deck and print specs, and the review. Send it to your ${esc(currentBrand().rep)}.</p><div class="dialog-actions"><button class="primary" id="order-close">Done</button></div>`;
    $('#order-close').addEventListener('click', () => dialog.close());
  } catch (err) {
    $('#order-error').hidden = false;
    $('#order-error').textContent = err.message || String(err);
  } finally {
    $('#order-submit').disabled = false;
  }
});

selectShape(state.shapeId);
