/**
 * Encrypt a customer's private shapes under their shape code and add them to
 * src/config/privateShapes.js.
 *
 *   node scripts/add-private-shape.mjs ACME-2027 acme-shapes.json
 *
 * acme-shapes.json: { "label": "Acme shapes", "shapes": [
 *   { "type": "standard", "id": "acme-8.25", "width": 8.25, "name": "Acme 8.25\"" } ] }
 * Keep the code private: anyone with it can see these shapes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { encryptShapes, unlockShapes } from '../src/config/privateShapes.js';

const [code, file] = process.argv.slice(2);
if (!code || !file) { console.error('Usage: node scripts/add-private-shape.mjs <CODE> <shapes.json>'); process.exit(1); }
const payload = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(payload.shapes) || !payload.shapes.length) { console.error('The JSON needs a non-empty "shapes" array.'); process.exit(1); }
const entry = await encryptShapes(code, payload);
if (!(await unlockShapes(code, [entry]))) throw new Error('Round trip failed');
const path = new URL('../src/config/privateShapes.js', import.meta.url);
const src = readFileSync(path, 'utf8');
const marker = 'export const PRIVATE_SHAPES = [';
const at = src.indexOf(marker) + marker.length;
const line = `\n  ${JSON.stringify(entry)}, // ${payload.label ?? 'private shapes'}`;
writeFileSync(path, src.slice(0, at) + line + src.slice(at));
console.log(`Added "${payload.label ?? 'private shapes'}" (${payload.shapes.length} shape${payload.shapes.length === 1 ? '' : 's'}).`);
