/**
 * Canvas textures for the deck: maple, griptape, ply edge, and the printed
 * bottom composite (artwork + finish + drilled truck holes).
 */
import { truckHolePositions, TRUCK_HOLE_PATTERNS } from '../config/shapes.js';

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Procedural maple veneer, grain running along the deck (vertical). */
export function makeWoodCanvas(w, h, seed = 7) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7cfa3';
  ctx.fillRect(0, 0, w, h);
  const r = rand(seed);
  for (let i = 0; i < w * 0.6; i++) {
    const x = r() * w;
    const tone = 150 + r() * 60;
    ctx.strokeStyle = `rgba(${tone}, ${tone * 0.72}, ${tone * 0.42}, ${0.05 + r() * 0.12})`;
    ctx.lineWidth = 0.5 + r() * 2.5;
    ctx.beginPath();
    let px = x;
    ctx.moveTo(px, 0);
    for (let y = 0; y <= h; y += h / 40) {
      px += (r() - 0.5) * 3;
      ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  return c;
}

export function makeGripCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const r = rand(3);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 18 + r() * 34;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Ply stripes for the deck edge. v runs bottom (0) to top (1) of the deck. */
export function makePlyCanvas(plies = 7, colors = ['#d9b98a', '#c9a473', '#e3c79b']) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  for (let i = 0; i < plies; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(0, (i * c.height) / plies, c.width, c.height / plies);
    ctx.fillStyle = 'rgba(90,60,30,0.35)';
    ctx.fillRect(0, (i * c.height) / plies, c.width, 1);
  }
  return c;
}

/**
 * The printed bottom: a canvas covering the shape's bleed rectangle.
 * art:        canvas/bitmap of the artwork (any size, image top = nose)
 * placement:  from analysis/placement.js
 * finish:     regular | transparent | knockout
 */
const knockoutCache = new WeakMap();
/** Copy of the art with its plain background colour made transparent. */
function knockOutBackground(art, rgb, tolerance = 40) {
  const key = rgb.join(',');
  const cached = knockoutCache.get(art);
  if (cached?.key === key) return cached.canvas;
  const c = document.createElement('canvas');
  c.width = art.width;
  c.height = art.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(art, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const t2 = tolerance * tolerance;
  for (let p = 0; p < d.length; p += 4) {
    if ((d[p] - rgb[0]) ** 2 + (d[p + 1] - rgb[1]) ** 2 + (d[p + 2] - rgb[2]) ** 2 <= t2) d[p + 3] = 0;
  }
  ctx.putImageData(img, 0, 0);
  knockoutCache.set(art, { key, canvas: c });
  return c;
}

export function composeBottom({ art, shape, placement, finish = 'regular', height = 4096, holes = true, background = null, knockoutColor = null, emptyAs = 'wood' }) {
  const bw = shape.bleed.width;
  const bl = shape.bleed.length;
  const ppi = height / bl;
  const c = document.createElement('canvas');
  c.width = Math.round(bw * ppi);
  c.height = height;
  const ctx = c.getContext('2d');
  if (emptyAs === 'checker' && finish === 'knockout' && !background) {
    // Flat proof: show "no ink" as a checkerboard, the way design apps do.
    const s = Math.max(6, Math.round(ppi * 0.25));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#d6d6d6';
    for (let y = 0; y < c.height; y += s) for (let x = ((y / s) % 2) * s; x < c.width; x += s * 2) ctx.fillRect(x, y, s, s);
  } else {
    ctx.drawImage(makeWoodCanvas(256, 1024), 0, 0, c.width, c.height);
  }
  if (background) {
    // Stocked background pass colour, printed under the graphic.
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, c.width, c.height);
  }

  const aw = placement.artWidth * ppi;
  const al = placement.artLength * ppi;
  const ax = (c.width - aw) / 2;
  const ay = (c.height - al) / 2;
  if (art) {
    if (finish === 'regular') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ax, ay, aw, al);
      ctx.drawImage(art, ax, ay, aw, al);
    } else if (finish === 'transparent') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(art, ax, ay, aw, al);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      // Knockout: wood (or the background colour) shows where the art is
      // empty. A plain background colour in the file counts as empty.
      ctx.drawImage(knockoutColor ? knockOutBackground(art, knockoutColor) : art, ax, ay, aw, al);
    }
  }
  if (holes) drawHoles(ctx, shape, ppi, c.width, c.height, '#2a2018');
  return c;
}

/** Top face: griptape or bare wood, with the truck holes. Covers the deck's own width x length. */
export function composeTop({ shape, mode = 'grip', height = 2048, topArt = null, topPlacement = null }) {
  const ppi = height / shape.length;
  const c = document.createElement('canvas');
  c.width = Math.round(shape.width * ppi);
  c.height = height;
  const ctx = c.getContext('2d');
  if (mode === 'grip') {
    const pat = ctx.createPattern(makeGripCanvas(256), 'repeat');
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, c.width, c.height);
  } else {
    ctx.drawImage(makeWoodCanvas(256, 1024, 11), 0, 0, c.width, c.height);
  }
  if (mode === 'topPrint' && topArt && topPlacement) {
    const w = topPlacement.artWidth * ppi;
    const l = topPlacement.artLength * ppi;
    ctx.drawImage(topArt, (c.width - w) / 2, (c.height - l) / 2, w, l);
  }
  drawHoles(ctx, shape, ppi, c.width, c.height, mode === 'grip' ? '#000' : '#2a2018', -1);
  return c;
}

function drawHoles(ctx, shape, ppi, w, h, color, mirror = 1) {
  const d = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'].diameter;
  ctx.fillStyle = color;
  for (const [x, y] of truckHolePositions(shape)) {
    ctx.beginPath();
    ctx.arc(w / 2 - mirror * x * ppi, h / 2 - y * ppi, (d / 2) * ppi, 0, Math.PI * 2);
    ctx.fill();
  }
}
