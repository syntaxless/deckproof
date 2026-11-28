/**
 * Builds the 3D deck mesh from a catalog shape. Units are inches.
 *
 * Axes: x across the deck, y along it (+y = nose), z up out of the top.
 * The graphic is on the bottom (-z) face.
 */
import * as THREE from 'three';
import { halfWidthAt, notchHalfWidthAt, outlinePolygon, TRUCK_HOLE_PATTERNS } from '../config/shapes.js';

export const DECK_THICKNESS = 0.45; // 7-ply maple, roughly 7/16"
export const thicknessFor = (plies = 7) => 0.45 * (plies / 7);

/** Height of the deck's mid-surface at (x, y): concave plus nose/tail kicks. */
export function surfaceZ(shape, x, y) {
  const u = Math.min(1, Math.abs(x) / (shape.width / 2));
  let z = shape.concave * u * u;
  const pat = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'];
  const kickStart = shape.wheelbase / 2 + pat.along + 0.6;
  const blend = 2.2;
  const kick = (t, deg) => {
    if (t <= 0 || !deg) return 0;
    const tan = Math.tan((deg * Math.PI) / 180);
    return tan * (t < blend ? (t * t) / (2 * blend) : t - blend / 2);
  };
  z += y > 0 ? kick(y - kickStart, shape.noseKick) : kick(-y - kickStart, shape.tailKick);
  return z;
}

export function buildDeckGeometry(shape, { rows = 260, cols = 32 } = {}) {
  const T = thicknessFor(shape.plyCount);
  const half = shape.length / 2;
  const bw = shape.bleed.width;
  const bl = shape.bleed.length;
  const H = cols / 2; // columns per half (left: -hw..-inner, right: inner..hw)

  const top = { pos: [], uv: [], idx: [] };
  const bottom = { pos: [], uv: [], idx: [] };
  const perRow = 2 * (H + 1);

  for (let r = 0; r <= rows; r++) {
    // Denser rows near the tips, where the outline curves fastest.
    const y = -half * Math.cos((Math.PI * r) / rows);
    const hw = Math.max(halfWidthAt(shape, y), 1e-4);
    const inner = Math.min(notchHalfWidthAt(shape, y), hw);
    for (let side = 0; side < 2; side++) {
      for (let c = 0; c <= H; c++) {
        const t = c / H;
        const x = side === 0 ? -hw + (hw - inner) * t : inner + (hw - inner) * t;
        const z = surfaceZ(shape, x, y);
        // Bottom UVs are mirrored in x so the art reads correctly when the
        // deck is flipped over to look at the graphic.
        top.pos.push(x, y, z + T / 2);
        top.uv.push((x + shape.width / 2) / shape.width, (y + half) / shape.length);
        bottom.pos.push(x, y, z - T / 2);
        bottom.uv.push((bw / 2 - x) / bw, (y + bl / 2) / bl);
      }
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let side = 0; side < 2; side++) {
      for (let c = 0; c < H; c++) {
        const a = r * perRow + side * (H + 1) + c;
        const b = a + 1;
        const d = a + perRow;
        const e = d + 1;
        top.idx.push(a, b, e, a, e, d);
        bottom.idx.push(a, e, b, a, d, e);
      }
    }
  }

  // Side wall: follow the full outline (including any tail notch).
  const loop = outlinePolygon(shape, 220);
  const side = { pos: [], uv: [], idx: [] };
  let perim = 0;
  for (let i = 0; i <= loop.length; i++) {
    const [x, y] = loop[i % loop.length];
    if (i > 0) {
      const [px, py] = loop[i - 1];
      perim += Math.hypot(x - px, y - py);
    }
    const z = surfaceZ(shape, x, y);
    side.pos.push(x, y, z - T / 2, x, y, z + T / 2);
    side.uv.push(perim / 4, 0, perim / 4, 1);
  }
  for (let i = 0; i < loop.length; i++) {
    const a = i * 2;
    side.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  const make = (g) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setIndex(g.idx);
    geo.computeVertexNormals();
    return geo;
  };
  return { top: make(top), bottom: make(bottom), side: make(side) };
}
