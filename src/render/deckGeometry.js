/**
 * Builds the 3D deck mesh from a catalog shape. Units are inches.
 *
 * Axes: x across the deck, y along it (+y = nose), z up out of the top.
 * The graphic is on the bottom (-z) face.
 */
import * as THREE from 'three';
import { halfWidthAt, TRUCK_HOLE_PATTERNS } from '../config/shapes.js';

export const DECK_THICKNESS = 0.45; // 7-ply maple, roughly 7/16"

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

export function buildDeckGeometry(shape, { rows = 260, cols = 28 } = {}) {
  const T = DECK_THICKNESS;
  const half = shape.length / 2;
  const bw = shape.bleed.width;
  const bl = shape.bleed.length;

  const top = { pos: [], uv: [], idx: [] };
  const bottom = { pos: [], uv: [], idx: [] };
  const rightEdge = [];
  const leftEdge = [];

  for (let r = 0; r <= rows; r++) {
    // Denser rows near the tips, where the outline curves fastest.
    const s = r / rows;
    const y = -half + shape.length * (0.5 - 0.5 * Math.cos(Math.PI * s));
    const hw = Math.max(halfWidthAt(shape, y), 1e-4);
    for (let c = 0; c <= cols; c++) {
      const x = -hw + (2 * hw * c) / cols;
      const z = surfaceZ(shape, x, y);
      // Bottom UVs are mirrored in x so the art reads correctly when the deck
      // is flipped over to look at the graphic.
      const u = (bw / 2 - x) / bw;
      const v = (y + bl / 2) / bl;
      top.pos.push(x, y, z + T / 2);
      top.uv.push((x + shape.width / 2) / shape.width, (y + half) / shape.length);
      bottom.pos.push(x, y, z - T / 2);
      bottom.uv.push(u, v);
    }
    rightEdge.push([hw, y]);
    leftEdge.push([-hw, y]);
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      top.idx.push(a, b, e, a, e, d);
      bottom.idx.push(a, e, b, a, d, e);
    }
  }

  // Side wall: walk the outline (right edge up, left edge down).
  const loop = [...rightEdge, ...leftEdge.reverse()];
  const side = { pos: [], uv: [], idx: [] };
  let perim = 0;
  for (let i = 0; i < loop.length; i++) {
    const [x, y] = loop[i];
    if (i > 0) perim += Math.hypot(x - loop[i - 1][0], y - loop[i - 1][1]);
    const z = surfaceZ(shape, x, y);
    side.pos.push(x, y, z - T / 2, x, y, z + T / 2);
    side.uv.push(perim / 4, 0, perim / 4, 1);
  }
  for (let i = 0; i < loop.length - 1; i++) {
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
