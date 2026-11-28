/**
 * Built-in sample artwork so the proof can be tried without a file.
 * Each returns a File, so it goes through the same pipeline as an upload.
 */
import { getShape, outlinePolygon, truckHolePositions } from '../config/shapes.js';

function toFile(canvas, name, type = 'image/png') {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(new File([b], name, { type })), type, 0.92));
}

/** Print-ready: full bleed 9" x 34" at 300 dpi, gradients, nothing near the edge. */
export async function goodSample() {
  const dpi = 300;
  const c = document.createElement('canvas');
  c.width = 9 * dpi;
  c.height = 34 * dpi;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, '#1b2a6b');
  g.addColorStop(0.5, '#c2185b');
  g.addColorStop(1, '#ff9f1c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  // Sun and rings, all well inside the safe area.
  ctx.fillStyle = 'rgba(255, 230, 160, 0.9)';
  ctx.beginPath();
  ctx.arc(c.width / 2, c.height * 0.42, 2.6 * dpi, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 10, 40, 0.85)';
  for (let i = 0; i < 14; i++) {
    ctx.lineWidth = 0.06 * dpi;
    ctx.beginPath();
    ctx.moveTo(1.2 * dpi, c.height * 0.5 + i * 0.32 * dpi);
    ctx.lineTo(c.width - 1.2 * dpi, c.height * 0.5 + i * 0.32 * dpi);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff6e0';
  ctx.font = `bold ${0.9 * dpi}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(c.width / 2, c.height * 0.75);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('SUNSET', 0, 0.3 * dpi);
  ctx.restore();
  return toFile(c, 'sunset-9x34-300dpi.png');
}

/** Two-colour logo, small, for the direct screen path. */
export async function logoSample() {
  const dpi = 300;
  const c = document.createElement('canvas');
  c.width = 9 * dpi;
  c.height = 34 * dpi;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.arc(c.width / 2, c.height / 2, 2.4 * dpi, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e53935';
  ctx.beginPath();
  ctx.moveTo(c.width / 2, c.height / 2 - 1.8 * dpi);
  ctx.lineTo(c.width / 2 + 1.6 * dpi, c.height / 2 + 1.2 * dpi);
  ctx.lineTo(c.width / 2 - 1.6 * dpi, c.height / 2 + 1.2 * dpi);
  ctx.closePath();
  ctx.fill();
  return toFile(c, 'logo-2color.png');
}

/**
 * Common mistakes: low resolution (enlarged), RGB neon colours, the deck
 * outline and truck holes flattened in, and text right at the edge.
 */
export async function problemSample(shapeId = 'mellow-8.0') {
  const shape = getShape(shapeId);
  const small = document.createElement('canvas');
  const lowDpi = 40;
  small.width = 9 * lowDpi;
  small.height = 34 * lowDpi;
  let ctx = small.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, small.width, small.height);
  ctx.fillStyle = '#00ff66';
  ctx.fillRect(0, small.height * 0.2, small.width, small.height * 0.25);
  ctx.fillStyle = '#0033ff';
  ctx.fillRect(0, small.height * 0.55, small.width, small.height * 0.2);

  // Enlarge 3x (a classic "fix" that doesn't add detail).
  const dpi = lowDpi * 3;
  const c = document.createElement('canvas');
  c.width = 9 * dpi;
  c.height = 34 * dpi;
  ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, c.width, c.height);

  const toPx = ([x, y]) => [c.width / 2 + x * dpi, c.height / 2 - y * dpi];
  // Template outline and truck holes baked in.
  ctx.strokeStyle = '#000';
  ctx.lineWidth = Math.max(2, 0.02 * dpi);
  ctx.beginPath();
  outlinePolygon(shape).forEach((p, i) => (i ? ctx.lineTo(...toPx(p)) : ctx.moveTo(...toPx(p))));
  ctx.closePath();
  ctx.stroke();
  for (const h of truckHolePositions(shape)) {
    ctx.beginPath();
    ctx.arc(...toPx(h), 0.105 * dpi, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Text hugging the rail.
  ctx.fillStyle = '#ff00aa';
  ctx.font = `bold ${0.7 * dpi}px system-ui, sans-serif`;
  ctx.save();
  ctx.translate(c.width / 2 + (shape.width / 2 - 0.12) * dpi, c.height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('RIDE OR DIE RIDE OR DIE', 0, 0);
  ctx.restore();
  // Smaller canvas so the upscale shows at low dpi, then blur slightly.
  const out = document.createElement('canvas');
  out.width = Math.round(9 * 100);
  out.height = Math.round(34 * 100);
  const octx = out.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(c, 0, 0, out.width, out.height);
  return toFile(out, 'my-deck-FINAL-v3.jpg', 'image/jpeg');
}
