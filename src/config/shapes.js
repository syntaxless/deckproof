/**
 * Curated deck shape catalog.
 *
 * Every shape is plain data, so adding or editing a shape means editing this
 * file only. The 3D model, the flat template view, and the preflight checks
 * all read from here.
 *
 * Units are inches. Coordinates: y runs along the deck (+y = nose), x runs
 * across the deck, and (0, 0) is the deck center.
 *
 * Fields
 *   id, name, family    identifiers and grouping for the picker
 *   width, length       overall deck size
 *   wheelbase           distance between the two INNER truck holes
 *   nose, tail          distance from inner truck hole to the tip
 *   noseKick, tailKick  kick angle in degrees (0 = flat)
 *   concave             concave depth at the rails, inches
 *   concaveName         label shown to customers
 *   plies               veneer count
 *   profile.nose/tail   outline of each end: `taper` is how far (inches) from
 *                       the tip the outline starts narrowing, `exponent`
 *                       controls the curve (2 = round, <1.5 = pointy,
 *                       >3 = squared off), `tipWidth` keeps a flat tip
 *                       (fraction of width, 0 = closes to a point).
 *   outline             optional explicit polygon [[x, y], ...] for a custom
 *                       shape drawn from a supplier's vector file. When set it
 *                       replaces `profile`.
 *   bleed               printable artwork canvas {width, length}. Artwork is
 *                       mapped onto this rectangle centered on the deck.
 *   truckHoles          {pattern: 'new' | 'old'} hole layout, see below.
 *
 * Sources: stock widths, concave names, 7-ply maple, the 9" x 34" full-bleed
 * canvas for decks 8.5" and under, and the template list come from
 * pointdistribution.com (Skateboard Manufacturing and Artwork Templates
 * pages). Lengths, wheelbases, nose/tail lengths, kick angles, and pintail
 * widths are NOT published on those pages. They are typical industry values
 * and should be replaced with the factory's own spec sheet before launch.
 * See docs/PRINT_RULES.md.
 */

/** Standard truck hole layouts (inches). */
export const TRUCK_HOLE_PATTERNS = {
  // "New school": 2 1/8" along the deck, 1 5/8" across.
  new: { along: 2.125, across: 1.625, diameter: 0.21 },
  // "Old school": 2 1/2" along the deck, 1 5/8" across.
  old: { along: 2.5, across: 1.625, diameter: 0.21 },
};

const STANDARD_BLEED = { width: 9, length: 34 };

function popsicle(id, width, concaveName, overrides = {}) {
  // Typical popsicle proportions scale gently with width.
  const length = overrides.length ?? Math.round((31.0 + (width - 7.5) * 1.0) * 8) / 8;
  const wheelbase = overrides.wheelbase ?? Math.round((13.75 + (width - 7.5) * 0.5) * 8) / 8;
  const nose = overrides.nose ?? 7.0;
  const tail = length - wheelbase - nose - 2 * TRUCK_HOLE_PATTERNS.new.along;
  const bleed =
    width <= 8.5 ? STANDARD_BLEED : { width: width + 0.5, length: Math.max(34, length + 1.5) };
  return {
    id,
    name: `${Number.isInteger(width) ? width.toFixed(1) : width}" ${concaveName}`,
    family: 'Popsicle',
    width,
    length,
    wheelbase,
    nose,
    tail: Math.round(tail * 100) / 100,
    noseKick: concaveName === 'Steep' ? 22 : 19,
    tailKick: concaveName === 'Steep' ? 21 : 18,
    concave: concaveName === 'Steep' ? 0.6 : concaveName === 'Flat' ? 0.15 : 0.42,
    concaveName,
    plies: 7,
    profile: {
      nose: { taper: width * 0.55, exponent: 2.2, tipWidth: 0 },
      tail: { taper: width * 0.52, exponent: 2.3, tipWidth: 0 },
    },
    bleed,
    truckHoles: { pattern: 'new' },
    ...overrides,
  };
}

export const SHAPES = [
  popsicle('mellow-7.75', 7.75, 'Mellow'),
  popsicle('mellow-8.0', 8.0, 'Mellow'),
  popsicle('mellow-8.25', 8.25, 'Mellow'),
  popsicle('steep-8.0', 8.0, 'Steep'),
  popsicle('steep-8.25', 8.25, 'Steep'),
  popsicle('steep-8.5', 8.5, 'Steep'),
  popsicle('xl-8.75', 8.75, 'Steep', { name: '8.75" XL Street', family: 'XL Street' }),
  popsicle('xl-9.0', 9.0, 'Steep', { name: '9.0" XL Street', family: 'XL Street' }),
  popsicle('mini-7.5', 7.5, 'Mellow', {
    name: '7.5" Mini Standard',
    family: 'Mini',
    length: 28.5,
    wheelbase: 13.0,
    nose: 6.25,
  }),
  {
    id: 'os-pig-10',
    name: '10" Old School Pig',
    family: 'Old School',
    width: 10,
    length: 31.5,
    wheelbase: 15.0,
    nose: 5.0,
    tail: 6.5,
    noseKick: 12,
    tailKick: 22,
    concave: 0.45,
    concaveName: 'Old School',
    plies: 7,
    profile: {
      nose: { taper: 3.0, exponent: 3.2, tipWidth: 0.45 },
      tail: { taper: 3.2, exponent: 3.5, tipWidth: 0.55 },
    },
    bleed: { width: 10.5, length: 34 },
    truckHoles: { pattern: 'old' },
  },
  {
    id: 'cruiser-7.88',
    name: '7.88" Cruiser',
    family: 'Cruiser',
    width: 7.88,
    length: 29.0,
    wheelbase: 14.25,
    nose: 4.25,
    tail: 6.25,
    noseKick: 6,
    tailKick: 18,
    concave: 0.3,
    concaveName: 'Mellow',
    plies: 7,
    profile: {
      nose: { taper: 5.5, exponent: 2.0, tipWidth: 0 },
      tail: { taper: 3.6, exponent: 2.6, tipWidth: 0.35 },
    },
    bleed: STANDARD_BLEED,
    truckHoles: { pattern: 'new' },
  },
  {
    id: 'pintail-42',
    name: '42" Pintail Longboard',
    family: 'Longboard',
    width: 9.25,
    length: 42,
    wheelbase: 28.0,
    nose: 4.0,
    tail: 5.75,
    noseKick: 0,
    tailKick: 0,
    concave: 0.2,
    concaveName: 'Pintail LB',
    plies: 7,
    profile: {
      nose: { taper: 18, exponent: 2.0, tipWidth: 0 },
      tail: { taper: 21, exponent: 1.25, tipWidth: 0 },
    },
    bleed: { width: 9.75, length: 43.5 },
    truckHoles: { pattern: 'new' },
  },
];

export function getShape(id) {
  return SHAPES.find((s) => s.id === id) ?? SHAPES[0];
}

/**
 * Half-width of the deck at position y (inches from center, +y = nose).
 * Returns 0 outside the deck.
 */
export function halfWidthAt(shape, y) {
  const half = shape.length / 2;
  if (y > half || y < -half) return 0;
  if (shape.outline) return halfWidthFromPolygon(shape.outline, y);
  const end = y >= 0 ? shape.profile.nose : shape.profile.tail;
  const fromTip = half - Math.abs(y);
  if (fromTip >= end.taper) return shape.width / 2;
  const t = 1 - fromTip / end.taper; // 0 at taper start, 1 at tip
  const p = end.exponent;
  const curve = Math.pow(Math.max(0, 1 - Math.pow(t, p)), 1 / p);
  const tip = end.tipWidth ?? 0;
  return (shape.width / 2) * (tip + (1 - tip) * curve);
}

function halfWidthFromPolygon(poly, y) {
  let max = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    if ((y1 <= y && y2 >= y) || (y2 <= y && y1 >= y)) {
      const t = y2 === y1 ? 0 : (y - y1) / (y2 - y1);
      max = Math.max(max, Math.abs(x1 + t * (x2 - x1)));
    }
  }
  return max;
}

/** Closed outline polygon of the deck, as [[x, y], ...], counter-clockwise. */
export function outlinePolygon(shape, segments = 160) {
  if (shape.outline) return shape.outline;
  const pts = [];
  const half = shape.length / 2;
  for (let i = 0; i <= segments; i++) {
    const y = -half + (shape.length * i) / segments;
    pts.push([halfWidthAt(shape, y), y]);
  }
  for (let i = segments; i >= 0; i--) {
    const y = -half + (shape.length * i) / segments;
    pts.push([-halfWidthAt(shape, y), y]);
  }
  return pts;
}

/** Centers of all 8 truck holes, as [[x, y], ...]. */
export function truckHolePositions(shape) {
  const pat = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'];
  const inner = shape.wheelbase / 2;
  const holes = [];
  for (const side of [1, -1]) {
    for (const along of [inner, inner + pat.along]) {
      for (const across of [-pat.across / 2, pat.across / 2]) {
        holes.push([across, side * along]);
      }
    }
  }
  return holes;
}

/** Distance from point (x, y) to the deck edge. Positive inside, negative outside. */
export function signedDistanceToEdge(shape, x, y, poly = outlinePolygon(shape)) {
  let min = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi;
    const dy = yj - yi;
    const len2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / len2));
    const px = xi + t * dx - x;
    const py = yi + t * dy - y;
    min = Math.min(min, px * px + py * py);
  }
  const d = Math.sqrt(min);
  return inside ? d : -d;
}
