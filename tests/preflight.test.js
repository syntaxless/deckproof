import { describe, it, expect } from 'vitest';
import { SHAPES, getShape, halfWidthAt, truckHolePositions, signedDistanceToEdge } from '../src/config/shapes.js';
import { computePlacement, imageToDeck } from '../src/analysis/placement.js';
import { runPreflight, distanceGrid, recommendMethod } from '../src/analysis/preflight.js';
import { sharpness, outOfGamutShare, palette, gradientShare } from '../src/analysis/metrics.js';

/** Build an RGBA test image from a per-pixel function. */
function makeImg(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = fn(x, y);
      const p = (y * w + x) * 4;
      data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = a;
    }
  }
  return { width: w, height: h, data };
}

const shape = getShape('std-8', 'mellow');
const meta = (w, h, extra = {}) => ({ fileName: 'art.png', mime: 'image/png', bytes: 1e6, pixelWidth: w, pixelHeight: h, colorSpace: 'rgb', ...extra });
const status = (r, id) => r.checks.find((c) => c.id === id)?.status;

// A full-bleed gradient with a central motif: the "good" case.
const gradientArt = makeImg(225, 850, (x, y) => {
  const t = y / 850;
  const inMotif = Math.hypot(x - 112, y - 400) < 60;
  return inMotif ? [250, 230, 160] : [30 + 200 * t, 40 + 60 * t, 120 - 80 * t];
});

describe('shape catalog', () => {
  it('every shape has sane geometry', () => {
    for (const s of SHAPES) {
      expect(s.tail, s.id).toBeGreaterThan(2);
      expect(halfWidthAt(s, 0)).toBeCloseTo(s.width / 2);
      expect(halfWidthAt(s, s.length / 2 + 0.01)).toBe(0);
      expect(truckHolePositions(s)).toHaveLength(8);
      expect(s.bleed.width).toBeGreaterThanOrEqual(s.width + 0.5 - 1e-9);
      expect(s.bleed.length).toBeGreaterThanOrEqual(s.length + 0.5);
      // Every truck hole sits on the deck, well inside the edge.
      for (const [x, y] of truckHolePositions(s)) expect(signedDistanceToEdge(s, x, y)).toBeGreaterThan(0.5);
    }
  });
  it('uses the 9" x 34" artboard for standard decks 8.5" and under and the cruisers', () => {
    for (const s of SHAPES.filter((s) => (['Standard', 'Mini'].includes(s.family) && s.width <= 8.5) || s.family === 'Cruiser')) expect(s.bleed).toEqual({ width: 9, length: 34 });
  });
  it('has every shape with a template on Point\'s template page', () => {
    expect(SHAPES).toHaveLength(22);
    const ids = SHAPES.map((s) => s.id);
    for (const id of ['std-7.25', 'std-7.5', 'std-8.5', 'std-9', 'cruiser-6.00', 'cruiser-7.44', 'os-pig-10', 'os-fish-9.75', 'pintail-36', 'pintail-46']) expect(ids).toContain(id);
  });
  it('applies concave options', () => {
    expect(getShape('std-8', 'steep').concave).toBeGreaterThan(getShape('std-8', 'mellow').concave);
    expect(getShape('std-8', 'pintail').concaveId).toBe('mellow'); // not offered -> default
  });
  it('cuts the fish tail notch into the outline', () => {
    const fish = getShape('os-fish-9.75');
    expect(signedDistanceToEdge(fish, 0, -fish.length / 2 + 0.3)).toBeLessThan(0); // inside the notch = off the deck
    expect(signedDistanceToEdge(fish, 3, -fish.length / 2 + 0.3)).toBeGreaterThan(0);
  });
});

describe('placement', () => {
  it('reports dpi at print size', () => {
    expect(computePlacement(2700, 10200, shape).dpi).toBeCloseTo(300);
    expect(computePlacement(900, 3400, shape).dpi).toBeCloseTo(100);
  });
  it('cover crops, contain leaves gaps', () => {
    const cover = computePlacement(3000, 10200, shape, 'cover');
    expect(cover.croppedShare).toBeGreaterThan(0.05);
    const contain = computePlacement(3000, 10200, shape, 'contain');
    expect(contain.uncoveredShare).toBeGreaterThan(0.05);
  });
});

describe('preflight', () => {
  it('passes print-ready full-bleed art and recommends digital for gradients', () => {
    const r = runPreflight({ meta: meta(2700, 10200), analysis: gradientArt, shape });
    expect(status(r, 'resolution')).toBe('pass');
    expect(status(r, 'aspect')).toBe('pass');
    expect(status(r, 'bleed')).toBe('pass');
    expect(status(r, 'template-lines')).toBe('pass');
    expect(status(r, 'safe-area')).toBe('pass');
    expect(r.recommendation.method).toBe('digital');
    expect(r.printReady).toBe(true);
  });

  it('fails low resolution and warns in between', () => {
    expect(status(runPreflight({ meta: meta(900, 3400), analysis: gradientArt, shape }), 'resolution')).toBe('fail');
    expect(status(runPreflight({ meta: meta(1800, 6800), analysis: gradientArt, shape }), 'resolution')).toBe('warn');
  });

  it('fails landscape art and warns on wrong proportions', () => {
    const land = makeImg(400, 200, () => [100, 100, 100]);
    expect(status(runPreflight({ meta: meta(4000, 2000), analysis: land, shape }), 'aspect')).toBe('fail');
    const wide = makeImg(300, 850, () => [100, 100, 100]);
    expect(status(runPreflight({ meta: meta(3600, 10200), analysis: wide, shape }), 'aspect')).toBe('warn');
  });

  it('fails when contain fit leaves the bleed uncovered', () => {
    const wide = makeImg(300, 850, () => [100, 100, 100]);
    const r = runPreflight({ meta: meta(3600, 10200), analysis: wide, shape, options: { fit: 'contain' } });
    expect(status(r, 'bleed')).toBe('fail');
  });

  it('detects a deck outline and truck holes flattened into the art', () => {
    const W = 675, H = 2550; // 75 ppi
    const pl = computePlacement(W, H, shape);
    const grid = distanceGrid(shape, 0.02);
    const holes = truckHolePositions(shape);
    const art = makeImg(W, H, (x, y) => {
      const [dx, dy] = imageToDeck(pl, x + 0.5, y + 0.5);
      const onLine = Math.abs(grid.lookup(dx, dy)) < 0.02;
      const onHole = holes.some(([hx, hy]) => Math.abs(Math.hypot(dx - hx, dy - hy) - 0.105) < 0.02);
      return onLine || onHole ? [0, 0, 0] : [240, 200, 60];
    });
    const r = runPreflight({ meta: meta(W, H), analysis: art, shape });
    expect(status(r, 'template-lines')).toBe('fail');
    expect(r.printReady).toBe(false);
  });

  it('warns when text-like detail hugs the rail', () => {
    const W = 225, H = 850;
    const pl = computePlacement(W, H, shape);
    const art = makeImg(W, H, (x, y) => {
      const [dx, dy] = imageToDeck(pl, x + 0.5, y + 0.5);
      const nearRail = Math.abs(dx) > 3.8 && Math.abs(dx) < 4.0 && Math.abs(dy) < 8;
      return nearRail && (Math.floor(y / 3) % 2 === 0) ? [0, 0, 0] : [255, 220, 0];
    });
    const r = runPreflight({ meta: meta(2700, 10200), analysis: art, shape });
    expect(status(r, 'safe-area')).toBe('warn');
    expect(r.hotspots.length).toBeGreaterThan(0);
  });

  it('warns when art stops at the deck outline with white in the bleed', () => {
    const W = 225, H = 850;
    const pl = computePlacement(W, H, shape);
    const grid = distanceGrid(shape);
    const art = makeImg(W, H, (x, y) => {
      const [dx, dy] = imageToDeck(pl, x + 0.5, y + 0.5);
      return grid.lookup(dx, dy) > 0 ? [20, 60, 200] : [255, 255, 255];
    });
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: art, shape }), 'bleed')).toBe('warn');
  });

  it('recognises CMYK files', () => {
    const r = runPreflight({ meta: meta(2700, 10200, { colorSpace: 'cmyk', mime: 'image/jpeg' }), analysis: gradientArt, shape });
    expect(status(r, 'color-mode')).toBe('pass');
  });

  it('rejects unsupported formats', () => {
    const r = runPreflight({ meta: meta(2700, 10200, { mime: 'image/vnd.adobe.photoshop', fileName: 'a.psd' }), analysis: gradientArt, shape });
    expect(status(r, 'file-type')).toBe('fail');
  });
});

describe('recommendation: spot vs CMYK process, never screen', () => {
  const twoColorFull = makeImg(225, 850, (x, y) => (y < 425 ? [0, 0, 0] : [230, 30, 30]));
  const smallLogo = makeImg(225, 850, (x, y) => (Math.hypot(x - 112, y - 425) < 50 ? [0, 0, 0] : [255, 255, 255]));
  const sixColor = makeImg(225, 850, (x, y) => [[0, 0, 0], [230, 30, 30], [30, 160, 60], [20, 60, 200], [250, 220, 0], [240, 240, 240]][Math.floor(y / 142)]);

  it('always recommends digital heat transfer', () => {
    for (const art of [twoColorFull, smallLogo, sixColor, gradientArt]) {
      for (const quantity of [1, 25, 500]) {
        expect(runPreflight({ meta: meta(2700, 10200), analysis: art, shape, options: { quantity } }).recommendation.method).toBe('digital');
      }
    }
  });
  it('spot colours for 4 or fewer flat colours', () => {
    const r = runPreflight({ meta: meta(2700, 10200), analysis: twoColorFull, shape });
    expect(r.recommendation.colorMode).toBe('spot');
    expect(status(r, 'color-count')).toBe('pass');
  });
  it('CMYK process above 4 colours or with gradients', () => {
    expect(runPreflight({ meta: meta(2700, 10200), analysis: sixColor, shape }).recommendation.colorMode).toBe('process');
    expect(runPreflight({ meta: meta(2700, 10200), analysis: gradientArt, shape }).recommendation.colorMode).toBe('process');
  });
  it('flags spot colours chosen for art that needs process', () => {
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: gradientArt, shape, options: { colorMode: 'spot' } }), 'color-count')).toBe('fail');
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: sixColor, shape, options: { colorMode: 'spot' } }), 'color-count')).toBe('warn');
  });
  it('specialty inks add a combined screen layer and a warning', () => {
    const r = runPreflight({ meta: meta(2700, 10200), analysis: twoColorFull, shape, options: { extras: { metallic: true } } });
    expect(r.recommendation.combined).toBe(true);
    expect(status(r, 'extras')).toBe('warn');
  });
  it('screen methods still check their limits when an artist picks them', () => {
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: gradientArt, shape, options: { method: 'screenTransfer' } }), 'method-fit')).toBe('fail');
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: twoColorFull, shape, options: { method: 'directScreen' } }), 'method-fit')).toBe('fail');
    expect(status(runPreflight({ meta: meta(2700, 10200), analysis: smallLogo, shape, options: { method: 'directScreen' } }), 'method-fit')).toBe('pass');
  });
  it('warns when a background colour is hidden under full-bleed art', () => {
    const r = runPreflight({ meta: meta(2700, 10200), analysis: twoColorFull, shape, options: { background: 'black' } });
    expect(status(r, 'background')).toBe('warn');
  });
  it('recommendMethod is usable on its own', () => {
    expect(recommendMethod({ colors: 6, hasGradients: false, contentSize: { fullBleed: true } }).colorMode).toBe('process');
    expect(recommendMethod({ colors: 4, hasGradients: false, contentSize: { fullBleed: true } }).colorMode).toBe('spot');
  });
});

describe('metrics', () => {
  it('sharpness separates crisp from enlarged edges', () => {
    const crisp = makeImg(200, 200, (x) => (Math.floor(x / 10) % 2 ? [255, 255, 255] : [0, 0, 0]));
    // Same stripes, enlarged 3x with linear interpolation.
    const soft = makeImg(200, 200, (x) => {
      const period = 30;
      const t = (x % period) / period;
      const v = t < 0.45 ? 0 : t < 0.55 ? ((t - 0.45) / 0.1) * 255 : t < 0.95 ? 255 : 255 - ((t - 0.95) / 0.05) * 255;
      return [v, v, v];
    });
    expect(sharpness(crisp)).toBeGreaterThan(1.6);
    expect(sharpness(soft)).toBeLessThan(1.4);
  });
  it('flags neon RGB colours as out of CMYK gamut but not neutrals', () => {
    expect(outOfGamutShare(makeImg(10, 10, () => [0, 0, 255]))).toBe(1);
    expect(outOfGamutShare(makeImg(10, 10, () => [0, 255, 100]))).toBe(1);
    expect(outOfGamutShare(makeImg(10, 10, () => [128, 128, 128]))).toBe(0);
    expect(outOfGamutShare(makeImg(10, 10, () => [180, 60, 50]))).toBe(0);
  });
  it('counts palette colours and detects gradients', () => {
    expect(palette(makeImg(50, 50, (x) => (x < 25 ? [0, 0, 0] : [255, 0, 0]))).count).toBe(2);
    expect(gradientShare(gradientArt)).toBeGreaterThan(0.12);
    expect(gradientShare(makeImg(50, 50, (x) => (x < 25 ? [0, 0, 0] : [255, 0, 0])))).toBeLessThan(0.05);
  });
});
