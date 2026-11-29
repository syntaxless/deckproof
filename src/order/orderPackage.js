/**
 * Builds the order package: everything production needs to quote and print
 * a deck, in one place. Pure data in, Uint8Array (zip) + JSON out.
 */
import { zipSync, strToU8 } from 'fflate';

export const ORDER_SCHEMA_VERSION = 1;

/**
 * order = {
 *   customer: { name, email, company, phone, website, rep, notes },
 *   deck:     { shapeId, shapeName, template, concave, plies, width, length, wheelbase },
 *   print:    { method, colorMode, finish, background, veneer, extras, top, fit, quantity },
 *   review:   { status, printReady, checks: [{ id, status, title, detail }] },
 *   files:    { artwork: {name, bytes: Uint8Array}, topArtwork?, proofs: [{name, dataUrl}] }
 * }
 */
export function buildOrderJson(order) {
  return {
    schemaVersion: ORDER_SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    brand: order.brand ?? null,
    customer: order.customer,
    deck: order.deck,
    print: order.print,
    review: order.review,
    files: {
      artwork: order.files.artwork?.name ?? null,
      topArtwork: order.files.topArtwork?.name ?? null,
      proofs: order.files.proofs.map((p) => p.name),
    },
  };
}

export function buildOrderZip(order) {
  const json = buildOrderJson(order);
  const entries = { 'order.json': strToU8(JSON.stringify(json, null, 2)) };
  if (order.files.artwork) entries[`artwork/${order.files.artwork.name}`] = order.files.artwork.bytes;
  if (order.files.topArtwork) entries[`artwork/top-${order.files.topArtwork.name}`] = order.files.topArtwork.bytes;
  for (const p of order.files.proofs) entries[`proofs/${p.name}`] = dataUrlToBytes(p.dataUrl);
  return { json, zip: zipSync(entries, { level: 6 }) };
}

export function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.split(',')[1] ?? '';
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function validateCustomer(c) {
  const errors = {};
  if (!c.name?.trim()) errors.name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email ?? '')) errors.email = 'Enter a valid email.';
  return errors;
}
