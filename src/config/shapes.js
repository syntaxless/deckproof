/**
 * Deck shape catalog: every shape that has a print template on Point's
 * Artwork Templates page (pointdistribution.com/skateboard_artwork_templates/).
 *
 * Every shape is plain data, so adding or editing a shape means editing this
 * file only. The 3D model, the flat template view, and the preflight checks
 * all read from here.
 *
 * Units are inches. Coordinates: y runs along the deck (+y = nose), x runs
 * across the deck, and (0, 0) is the deck center.
 *
 * Shape fields
 *   id, name, family    identifiers and grouping for the picker
 *   template            name of Point's template file for this shape
 *   width, length       overall deck size
 *   wheelbase           distance between the two INNER truck holes
 *   nose                distance from inner truck hole to the nose tip
 *                       (tail is derived from length, wheelbase and holes)
 *   concaves            concave ids this shape is pressed in (first = default)
 *   plies               veneer count options (first = default)
 *   profile.nose/tail   outline of each end: `taper` is how far (inches) from
 *                       the tip the outline starts narrowing, `exponent`
 *                       controls the curve (2 = round, <1.5 = pointy,
 *                       >3 = squared off), `tipWidth` keeps a flat tip
 *                       (fraction of width, 0 = closes to a point).
 *                       `notch` {depth, width} cuts a swallow/fish tail.
 *   outline             optional explicit polygon [[x, y], ...] traced from
 *                       the template's vector file. When set it replaces
 *                       `profile`. This is how real template outlines go in.
 *   bleed               artwork canvas {width, length}, centered on the deck
 *   truckHoles          {pattern: 'new' | 'old'} hole layout
 *   estimated           true while dimensions are estimates, not the factory's
 *
 * Sources: the shape list, template names, and the 9" x 34" artboard for
 * standard decks 8.5" and under and the cruisers come from Point's templates.
 * Concave names and 7-ply maple come from the Skateboard Manufacturing page.
 * Lengths, wheelbases, nose lengths, kick angles, pintail and old-school
 * widths, and the artboards of the XL, old school and pintail templates are
 * ESTIMATES until the Illustrator templates are traced in.
 */

/** Standard truck hole layouts (inches). */
export const TRUCK_HOLE_PATTERNS = {
  // "New school": 2 1/8" along the deck, 1 5/8" across.
  new: { along: 2.125, across: 1.625, diameter: 0.21 },
  // "Old school": 2 1/2" along the deck, 1 5/8" across.
  old: { along: 2.5, across: 1.625, diameter: 0.21 },
};

/**
 * Concaves (press molds). Depth is the rise at the rails; kicks are degrees.
 * Names and descriptions: Skateboard Manufacturing page. Numbers: estimates.
 */
export const CONCAVES = {
  mellow: { id: 'mellow', name: 'Mellow', depth: 0.42, noseKick: 19, tailKick: 18, about: 'Flat spots past the outer truck holes for nose and tail slides. Usually the choice for technical skating.' },
  steep: { id: 'steep', name: 'Steep', depth: 0.6, noseKick: 22, tailKick: 21, about: 'Steep nose and tail with a medium to deep center concave. Point\'s best seller.' },
  flat: { id: 'flat', name: 'Flat', depth: 0.15, noseKick: 16, tailKick: 15, about: 'The OG flatter street concave.' },
  xl: { id: 'xl', name: 'XL Street', depth: 0.5, noseKick: 20, tailKick: 19, about: 'Street concave for 8.75" and 9" decks.' },
  mini: { id: 'mini', name: 'Mini Standard', depth: 0.38, noseKick: 18, tailKick: 17, about: 'Scaled-down street concave for small riders.' },
  cruiser: { id: 'cruiser', name: 'Cruiser', depth: 0.3, noseKick: 8, tailKick: 18, about: 'Mellow concave, small nose, kicktail.' },
  oldschool: { id: 'oldschool', name: 'Old School', depth: 0.45, noseKick: 12, tailKick: 22, about: 'Longer wheelbase for decks close to 10" wide. Deeper, steeper update of the late-80s mold.' },
  pintail: { id: 'pintail', name: 'Pintail LB', depth: 0.2, noseKick: 0, tailKick: 0, about: 'Flat longboard press for cruising and carving.' },
};

const STANDARD_BLEED = { width: 9, length: 34 };

function standard(width, { name, family = 'Standard', concaves = ['mellow', 'steep', 'flat'], length, wheelbase, nose = 7.0, bleed, template } = {}) {
  return {
    id: `std-${width}`,
    name: name ?? `${width.toFixed(2)}" Standard`,
    family,
    template: template ?? `${width.toFixed(2)} Standard Deck`,
    width,
    length: length ?? Math.round((31.0 + (width - 7.5) * 1.0) * 8) / 8,
    wheelbase: wheelbase ?? Math.round((13.75 + (width - 7.5) * 0.5) * 8) / 8,
    nose,
    concaves,
    plies: [7],
    profile: {
      nose: { taper: width * 0.55, exponent: 2.2, tipWidth: 0 },
      tail: { taper: width * 0.52, exponent: 2.3, tipWidth: 0 },
    },
    bleed: bleed ?? (width <= 8.5 ? STANDARD_BLEED : { width: width + 0.5, length: 34 }),
    truckHoles: { pattern: 'new' },
    estimated: true,
  };
}

function pintail(len, width, { nose = 4, wheelbase, id, template } = {}) {
  return {
    id: id ?? `pintail-${len}`,
    name: `${len}" Pintail`,
    family: 'Pintail',
    template: template ?? `${len} Pintail`,
    width,
    length: len,
    wheelbase: wheelbase ?? Math.round(len * 0.64 * 4) / 4,
    nose,
    concaves: ['pintail'],
    plies: [7, 8, 9],
    profile: {
      nose: { taper: len * 0.42, exponent: 2.0, tipWidth: 0 },
      tail: { taper: len * 0.5, exponent: 1.25, tipWidth: 0 },
    },
    bleed: { width: width + 0.5, length: len + 1.5 },
    truckHoles: { pattern: 'new' },
    estimated: true,
  };
}

const BASE_SHAPES = [
  // Standard / XL (size-specific templates; 7.50 is on the 7.50-8.50 combined template)
  standard(7.25, { name: '7.25" Mini', family: 'Mini', concaves: ['mini'], length: 28.0, wheelbase: 12.75, nose: 6.0, template: '7.25 Mini Standard' }),
  standard(7.5, { name: '7.50" Mini', family: 'Mini', concaves: ['mini', 'mellow', 'steep'], length: 29.0, wheelbase: 13.25, nose: 6.25, template: '7.50 Mini-8.50 Standard (combined)' }),
  standard(7.625, { name: '7.63" Standard', template: '7.63 Standard' }),
  standard(7.75),
  standard(7.875, { name: '7.88" Standard', template: '7.88 Standard' }),
  standard(8.0),
  standard(8.125, { name: '8.13" Standard', template: '8.13 Standard' }),
  standard(8.25),
  standard(8.375, { name: '8.38" Standard', template: '8.38 Standard' }),
  standard(8.5),
  standard(8.75, { name: '8.75" XL', family: 'XL', concaves: ['xl'], template: '8.75 XL' }),
  standard(9.0, { name: '9.00" XL', family: 'XL', concaves: ['xl'], template: '9.00 XL' }),
  // Cruisers (template artboard 9" x 34")
  {
    id: 'cruiser-6.00', name: '6.00" Mini Cruiser', family: 'Cruiser', template: '6.00 MiniCruiser',
    width: 6.0, length: 22.5, wheelbase: 13.0, nose: 2.75, concaves: ['cruiser'], plies: [7],
    profile: { nose: { taper: 3.6, exponent: 2.0, tipWidth: 0 }, tail: { taper: 2.6, exponent: 2.8, tipWidth: 0.4 } },
    bleed: STANDARD_BLEED, truckHoles: { pattern: 'new' }, estimated: true,
  },
  {
    id: 'cruiser-7.44', name: '7.44" Cruiser', family: 'Cruiser', template: '7.40 Cruiser (file: 7.44CRUISER)',
    width: 7.44, length: 28.0, wheelbase: 14.0, nose: 4.0, concaves: ['cruiser'], plies: [7],
    profile: { nose: { taper: 5.0, exponent: 2.0, tipWidth: 0 }, tail: { taper: 3.4, exponent: 2.6, tipWidth: 0.35 } },
    bleed: STANDARD_BLEED, truckHoles: { pattern: 'new' }, estimated: true,
  },
  {
    id: 'cruiser-7.88', name: '7.88" Cruiser', family: 'Cruiser', template: '7.88 Cruiser',
    width: 7.88, length: 29.0, wheelbase: 14.25, nose: 4.25, concaves: ['cruiser'], plies: [7],
    profile: { nose: { taper: 5.5, exponent: 2.0, tipWidth: 0 }, tail: { taper: 3.6, exponent: 2.6, tipWidth: 0.35 } },
    bleed: STANDARD_BLEED, truckHoles: { pattern: 'new' }, estimated: true,
  },
  // Old school
  {
    id: 'os-pig-10', name: '10" Pig', family: 'Old School', template: 'Pig 10 Old School',
    width: 10, length: 31.5, wheelbase: 15.0, nose: 5.0, concaves: ['oldschool'], plies: [7],
    profile: { nose: { taper: 3.0, exponent: 3.2, tipWidth: 0.45 }, tail: { taper: 3.2, exponent: 3.5, tipWidth: 0.55 } },
    bleed: { width: 10.5, length: 34 }, truckHoles: { pattern: 'old' }, estimated: true,
  },
  {
    id: 'os-fish-9.75', name: '9.75" Modern Fish', family: 'Old School', template: 'Modern Fish 9.75 Old School',
    width: 9.75, length: 31.25, wheelbase: 14.75, nose: 5.5, concaves: ['oldschool'], plies: [7],
    profile: {
      nose: { taper: 4.2, exponent: 2.4, tipWidth: 0.2 },
      tail: { taper: 3.0, exponent: 3.0, tipWidth: 0.7, notch: { depth: 1.6, width: 2.4 } },
    },
    bleed: { width: 10.25, length: 34 }, truckHoles: { pattern: 'old' }, estimated: true,
  },
  // Pintails
  pintail(36, 8.75, { wheelbase: 22.5, template: '36 Pintail' }),
  pintail(37, 8.75, { wheelbase: 23.5, template: '37/42/46 Pintail (combined)' }),
  pintail(40, 9.0, { wheelbase: 25.5, template: '40 Pintail' }),
  pintail(42, 9.25, { wheelbase: 27.5, template: '37/42/46 Pintail (combined)' }),
  pintail(46, 9.5, { wheelbase: 30.5, template: '37/42/46 Pintail (combined)' }),
];

export const SHAPE_FAMILIES = ['Mini', 'Standard', 'XL', 'Cruiser', 'Old School', 'Pintail'];

/** Resolve a shape with a concave (and ply count) into the full geometry. */
export function resolveShape(base, concaveId, plies) {
  const c = CONCAVES[base.concaves.includes(concaveId) ? concaveId : base.concaves[0]];
  const tail = base.length - base.wheelbase - base.nose - 2 * TRUCK_HOLE_PATTERNS[base.truckHoles.pattern].along;
  return {
    ...base,
    tail: Math.round(tail * 100) / 100,
    concaveId: c.id,
    concaveName: c.name,
    concave: c.depth,
    noseKick: c.noseKick,
    tailKick: c.tailKick,
    plyCount: base.plies.includes(plies) ? plies : base.plies[0],
  };
}

export const SHAPES = BASE_SHAPES.map((s) => resolveShape(s));

/**
 * Add a customer's private shapes (unlocked with a shape code). Each entry is
 * either a full shape like the ones above, or a shorthand
 * { type: 'standard', width, ...options } using the standard() helper.
 * Returns the resolved shapes that were added.
 */
export function addPrivateShapes(entries, groupName = 'Private') {
  const added = [];
  for (const e of entries) {
    const base = e.type === 'standard' ? { ...standard(e.width, e), ...(e.id ? { id: e.id } : {}) } : { ...e };
    base.id = base.id?.startsWith('private-') ? base.id : `private-${base.id ?? base.name}`;
    base.family = groupName;
    base.private = true;
    if (BASE_SHAPES.some((s) => s.id === base.id)) continue;
    BASE_SHAPES.push(base);
    const resolved = resolveShape(base);
    SHAPES.push(resolved);
    added.push(resolved);
  }
  if (added.length && !SHAPE_FAMILIES.includes(groupName)) SHAPE_FAMILIES.push(groupName);
  return added;
}

export function getShape(id, concaveId, plies) {
  const base = BASE_SHAPES.find((s) => s.id === id) ?? BASE_SHAPES[5];
  return resolveShape(base, concaveId, plies);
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
  // Cosine spacing puts more points near the tips, where the outline curves.
  const yAt = (i) => -half * Math.cos((Math.PI * i) / segments);
  for (let i = 0; i <= segments; i++) pts.push([halfWidthAt(shape, yAt(i)), yAt(i)]);
  const noseNotch = shape.profile?.nose?.notch;
  if (noseNotch) pts.push([noseNotch.width / 2, half], [0, half - noseNotch.depth], [-noseNotch.width / 2, half]);
  for (let i = segments; i >= 0; i--) pts.push([-halfWidthAt(shape, yAt(i)), yAt(i)]);
  const tailNotch = shape.profile?.tail?.notch;
  if (tailNotch) pts.push([-tailNotch.width / 2, -half], [0, -half + tailNotch.depth], [tailNotch.width / 2, -half]);
  return pts;
}

/** Half-width of a fish/swallow notch cut into the end at y (0 where there is none). */
export function notchHalfWidthAt(shape, y) {
  if (shape.outline) {
    const xs = [];
    const poly = shape.outline;
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(Math.abs(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)));
    }
    return xs.length >= 4 ? Math.min(...xs) : 0;
  }
  const end = y >= 0 ? shape.profile?.nose : shape.profile?.tail;
  const notch = end?.notch;
  if (!notch) return 0;
  const fromTip = shape.length / 2 - Math.abs(y);
  if (fromTip >= notch.depth || fromTip < 0) return 0;
  return (notch.width / 2) * (1 - fromTip / notch.depth);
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
