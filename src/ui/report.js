import { PRINT_METHODS, FINISHES } from '../config/preflight-rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ORDER = { fail: 0, warn: 1, info: 2, pass: 3 };

export function renderReport(el, report, { shape, options }) {
  const issues = report.checks.filter((c) => c.status === 'fail' || c.status === 'warn');
  const fails = issues.filter((c) => c.status === 'fail').length;
  const warns = issues.length - fails;
  const verdict = {
    pass: ['Print ready', 'No production issues found.'],
    warn: ['Print ready, with warnings', `${warns} thing${warns === 1 ? '' : 's'} to review before production.`],
    fail: ['Not print ready', `${fails} issue${fails === 1 ? '' : 's'} must be fixed${warns ? `, plus ${warns} warning${warns === 1 ? '' : 's'}` : ''}.`],
  }[report.status];

  const rec = report.recommendation;
  const method = PRINT_METHODS[rec.chosen];
  const overridden = options.method !== 'auto' && options.method !== rec.method;
  const s = report.stats;

  const checks = [...report.checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  el.innerHTML = `
    <h2>Artwork review</h2>
    <div class="verdict ${report.status}"><h3>${verdict[0]}</h3><p>${verdict[1]}</p></div>

    <div class="rec">
      <div class="label">${overridden ? 'Your chosen method' : 'Recommended print'}</div>
      <h3>${esc(method.name)}${rec.combined ? ' + screen-printed specialty layer' : ''}</h3>
      <div class="muted">${esc(FINISHES[options.finish].name)} finish on a ${esc(shape.name)}</div>
      <ul>${(overridden ? [`We'd recommend ${PRINT_METHODS[rec.method].name.toLowerCase()} for this art.`, ...rec.reasons] : rec.reasons).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      ${rec.alternatives.length ? `<div class="alt">Also possible: ${rec.alternatives.map((a) => `<b>${esc(PRINT_METHODS[a.method].name)}</b>: ${esc(a.why)}`).join(' ')}</div>` : ''}
    </div>

    <div class="stats">${Math.round(s.dpi)} dpi at print size · about ${s.colors} ink colour${s.colors === 1 ? '' : 's'}${s.totalColors > s.colors ? ' plus background' : ''}${s.gradientShare > 0.12 ? ', with gradients' : ''} · art covers ${s.contentSize.width.toFixed(1)}" x ${s.contentSize.length.toFixed(1)}"</div>
    <div class="swatches">${s.palette.map((c) => `<span title="${c.hex} · ${(c.share * 100).toFixed(0)}%" style="background:${c.hex}"></span>`).join('')}</div>

    <ul class="checks">
      ${checks
        .map(
          (c) => `<li data-check="${c.id}" data-status="${c.status}"><span class="badge ${c.status}">${c.status}</span><div>
            <b>${esc(c.title)}</b>${esc(c.detail)}
            ${c.fix && c.status !== 'pass' ? `<div class="fix"><strong>Fix:</strong> ${esc(c.fix)}</div>` : ''}
            <div class="src">Rule: ${esc(c.source)}</div></div></li>`,
        )
        .join('')}
    </ul>
    <p class="muted" style="font-size:11px;margin-top:12px">Automated checks catch technical problems. A person still signs off on the final proof.</p>`;
}
