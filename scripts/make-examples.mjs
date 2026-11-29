/**
 * Writes the downloadable example files to public/examples/.
 *   node scripts/make-examples.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { zipSync } from 'fflate';
import { exampleArt, psdWithSpotChannels, psdWithInkLayers, tiffWithSpotChannels, pdfWithSpotInks } from './example-builders.mjs';

const dir = new URL('../public/examples/', import.meta.url);
mkdirSync(dir, { recursive: true });
const art = exampleArt(300);
const files = {
  'spot-pdfx4-9x34.pdf': pdfWithSpotInks(),
  'spot-channels-9x34.psd': psdWithSpotChannels(art),
  'spot-channels-9x34.tif': tiffWithSpotChannels(art),
  'spot-layers-9x34.psd': psdWithInkLayers(art),
};
// Only the zip (and the tiny PDF) are published; the zip compresses the
// mostly-empty plates to a fraction of their size.
writeFileSync(new URL('spot-pdfx4-9x34.pdf', dir), files['spot-pdfx4-9x34.pdf']);
for (const [name, bytes] of Object.entries(files)) console.log(name, (bytes.length / 1048576).toFixed(1), 'MB');
const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v])), { level: 9 });
writeFileSync(new URL('deck-proof-example-files.zip', dir), zip);
console.log('zip', (zip.length / 1048576).toFixed(1), 'MB');
