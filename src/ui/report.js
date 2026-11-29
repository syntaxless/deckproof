import { currentBrand } from '../config/brands.js';
import { PRINT_METHODS, FINISHES, COLOR_MODES, BACKGROUNDS, VENEERS, TOP_OPTIONS } from '../config/preflight-rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ORDER = { fail: 0, warn: 1, info: 2, pass: 3 };

function checkList(checks) {
  return [...checks]
    .sort((a, b) => ORDER[a.status] - ORDER[b.status])
    .map(
      (c) => `<li data-check="${c.id}" data-status="${c.status}"><span class="badge ${c.status}">${c.status}</span><div>
        <b>${esc(c.title)}</b>${esc(c.detail)}
        ${c.fix && c.status !== 'pass' ? `<div class="fix"><strong>Fix:</strong> ${esc(c.fix)}</div>` : ''}
        ${c.source ? `<div class="src">Rule: ${esc(c.source)}</div>` : ''}</div></li>`,
    )
    .join('');
}

function inkList(sep) {
  const rgb = (c) => `rgb(${c.map(Math.round).join(',')})`;
  return `<ul class="inks">${sep.inks.map((i) => `<li data-kind="${i.kind}"><span class="ink-swatch${i.kind === 'white' ? ' white' : ''}" style="background:${rgb(i.rgb)}"></span><b>${esc(i.label)}</b>${i.name && i.label !== i.name ? `<span class="muted">${esc(i.name)}</span>` : ''}${i.coverage != null ? `<span class="muted">${i.coverage === 0 ? 'empty' : `${Math.max(1, Math.round(i.coverage * 100))}%`}</span>` : ''}</li>`).join('')}</ul>`;
}

export function renderReport(el, report, { shape, options, top, topReport }) {
  const allChecks = [...report.checks, ...(topReport?.checks ?? [])];
  const fails = allChecks.filter((c) => c.status === 'fail').length;
  const warns = allChecks.filter((c) => c.status === 'warn').length;
  const status = fails ? 'fail' : warns ? 'warn' : 'pass';
  const verdict = {
    pass: ['Print ready', 'No production issues found.'],
    warn: ['Print ready, with warnings', `${warns} thing${warns === 1 ? '' : 's'} to review before production.`],
    fail: ['Not print ready', `${fails} issue${fails === 1 ? '' : 's'} must be fixed${warns ? `, plus ${warns} warning${warns === 1 ? '' : 's'}` : ''}.`],
  }[status];

  const rec = report.recommendation;
  const method = PRINT_METHODS[rec.chosen];
  const mode = COLOR_MODES[rec.chosenColorMode];
  const modeOverridden = options.colorMode !== 'auto' && options.colorMode !== rec.colorMode;
  const s = report.stats;
  const specs = [
    `${shape.name}, ${shape.concaveName} concave, ${shape.plyCount}-ply`,
    `${FINISHES[options.finish].name} finish`,
    options.background !== 'none' ? `${BACKGROUNDS[options.background].name} background` : null,
    options.veneer !== 'maple' ? VENEERS[options.veneer].name : null,
    `Top: ${TOP_OPTIONS[top].name.toLowerCase()}`,
  ].filter(Boolean);

  el.innerHTML = `
    <h2>Artwork review</h2>
    <div class="verdict ${status}"><h3>${verdict[0]}</h3><p>${verdict[1]}</p></div>

    <div class="rec">
      <div class="label">${modeOverridden ? 'Your choice' : 'How to print it'}</div>
      <h3>${esc(mode.name)}</h3>
      <div class="muted">${esc(method.name)}${rec.combined ? ' + screen-printed specialty layer' : ''} · ${esc(specs.join(' · '))}</div>
      <ul>${(modeOverridden ? [`We'd recommend ${COLOR_MODES[rec.colorMode].name} for this art.`, ...rec.reasons] : rec.reasons).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      ${rec.notes?.length ? `<div class="alt">${rec.notes.map(esc).join(' ')}</div>` : ''}
    </div>

    <div class="stats">${s.vector ? 'Vector art' : `${Math.round(s.dpi)} dpi at print size`} · ${s.separations ? `${s.separations.inks.length} separated ink${s.separations.inks.length === 1 ? '' : 's'}` : `about ${s.colors} colour${s.colors === 1 ? '' : 's'}${s.totalColors > s.colors ? ' plus background' : ''}${s.gradientShare > 0.12 ? ', with gradients' : ''}`} · art covers ${s.contentSize.width.toFixed(1)}" x ${s.contentSize.length.toFixed(1)}"</div>
    ${s.separations ? inkList(s.separations) : `<div class="swatches">${s.palette.map((c) => `<span title="${c.hex} · ${(c.share * 100).toFixed(0)}%" style="background:${c.hex}"></span>`).join('')}</div>`}

    <ul class="checks">${checkList(report.checks)}</ul>
    ${topReport ? `<h2 style="margin-top:18px">Top print</h2><ul class="checks">${checkList(topReport.checks)}</ul>` : top === 'topPrint' ? '<p class="muted small" style="margin-top:14px">Add top print artwork to review it.</p>' : ''}
    <p class="muted" style="font-size:11px;margin-top:12px">Automated checks catch technical problems. ${currentBrand().aRep} still signs off on the final proof.</p>`;
}
