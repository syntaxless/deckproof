/**
 * Private deck shapes, unlocked with a shape code.
 *
 * Some customers have their own shapes. Their outlines stay hidden until the
 * customer types their code: each entry below is the shape data encrypted
 * with AES-GCM under a key derived from the code (PBKDF2-SHA-256), so the
 * code is the only way to read it, even though this file is public.
 *
 * To add one:  node scripts/add-private-shape.mjs <CODE> <shapes.json>
 * The JSON is { "label": "Acme shapes", "shapes": [ ...shape entries ] };
 * see addPrivateShapes() in shapes.js for the entry format.
 */
export const PRIVATE_SHAPES = [];

const ITERATIONS = 150_000;
const enc = new TextEncoder();
const b64 = (u8) => (typeof btoa === 'function' ? btoa(String.fromCharCode(...u8)) : Buffer.from(u8).toString('base64'));
const unb64 = (s) => Uint8Array.from(typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'), (c) => c.charCodeAt(0));
export const normalizeCode = (code) => String(code ?? '').trim().toUpperCase().replace(/\s+/g, '');

async function keyFor(code, salt) {
  const material = await crypto.subtle.importKey('raw', enc.encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptShapes(code, payload) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(code, salt);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload))));
  return { salt: b64(salt), iv: b64(iv), data: b64(data) };
}

/** Try a code against every entry. Returns the decrypted payload or null. */
export async function unlockShapes(code, entries = PRIVATE_SHAPES) {
  if (!normalizeCode(code)) return null;
  for (const e of entries) {
    try {
      const key = await keyFor(code, unb64(e.salt));
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, key, unb64(e.data));
      return JSON.parse(new TextDecoder().decode(plain));
    } catch {
      // wrong code for this entry
    }
  }
  return null;
}
