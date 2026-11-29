/**
 * Flat template proof: the artwork on the bleed canvas with the deck outline,
 * bleed and safe lines, truck holes, and the preflight hotspots drawn on top.
 * Drawn as seen from the graphic side, image top = nose.
 */
import { outlinePolygon, truckHolePositions, TRUCK_HOLE_PATTERNS } from '../config/shapes.js';
import { PREFLIGHT_RULES } from '../config/preflight-rules.js';
import { composeBottom } from '../render/textures.js';

export function drawFlatProof(canvas, { art, shape, placement, finish, background = null, knockoutColor = null, report, method, showHotspots = true }) {
  const bw = shape.bleed.width;
  const bl = shape.bleed.length;
  const H = 1400;
  const ppi = H / bl;
  canvas.width = Math.round(bw * ppi);
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(composeBottom({ art, shape, placement, finish, background, knockoutColor, height: H, holes: false, emptyAs: 'checker' }), 0, 0);

  const toPx = ([x, y]) => [canvas.width / 2 + x * ppi, H / 2 - y * ppi];
  const path = (pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(...toPx(p)) : ctx.moveTo(...toPx(p))));
    ctx.closePath();
  };
  const poly = outlinePolygon(shape);

  // Shade the trim waste outside the deck.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, H);
  poly.slice().reverse().forEach((p, i) => (i ? ctx.lineTo(...toPx(p)) : ctx.moveTo(...toPx(p))));
  ctx.closePath();
  ctx.fillStyle = 'rgba(20, 20, 28, 0.55)';
  ctx.fill('evenodd');
  ctx.restore();

  // Offset the outline along its outward normal (positive = outward).
  const offset = (d) =>
    poly.map(([x, y], i) => {
      const [x0, y0] = poly[(i - 1 + poly.length) % poly.length];
      const [x1, y1] = poly[(i + 1) % poly.length];
      let tx = x1 - x0, ty = y1 - y0;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      return [x + ty * d, y - tx * d];
    });

  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.strokeStyle = '#00d1ff';
  path(poly);
  ctx.stroke();

  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#ff3df2';
  path(offset(PREFLIGHT_RULES.layout.bleedPastEdge));
  ctx.stroke();
  ctx.strokeStyle = '#3dff7a';
  path(offset(-PREFLIGHT_RULES.layout.safeInsideEdge));
  ctx.stroke();
  ctx.setLineDash([]);

  // Truck holes.
  const d = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'].diameter;
  ctx.strokeStyle = '#00d1ff';
  for (const h of truckHolePositions(shape)) {
    ctx.beginPath();
    ctx.arc(...toPx(h), (d / 2) * ppi, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Direct screen print area.
  if (method === 'directScreen') {
    const m = PREFLIGHT_RULES.methods.directScreenMax;
    ctx.strokeStyle = '#ffb000';
    ctx.setLineDash([4, 4]);
    const [x0, y0] = toPx([-m.width / 2, m.length / 2]);
    ctx.strokeRect(x0, y0, m.width * ppi, m.length * ppi);
    ctx.setLineDash([]);
  }

  if (showHotspots && report?.hotspots) {
    ctx.fillStyle = 'rgba(255, 40, 40, 0.75)';
    for (const p of report.hotspots) {
      const [px, py] = toPx(p);
      ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
  }
}
