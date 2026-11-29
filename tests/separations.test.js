import { describe, it, expect } from 'vitest';
import * as UTIF from 'utif2';
import { classifyInk, parsePsd, psdToRgba, inkCoverage, summarizeInks } from '../src/analysis/separations.js';
import { tiffSpots, readPdfInks } from '../src/analysis/decodeProduction.js';
import { exampleArt, psdWithSpotChannels, tiffWithSpotChannels, pdfWithSpotInks, packBits } from '../scripts/example-builders.mjs';
import { checkInks } from '../src/analysis/preflight.js';
import { PREFLIGHT_RULES } from '../src/config/preflight-rules.js';

const art = exampleArt(12); // 108 x 408 px: small and fast

describe('classifyInk', () => {
  it('knows Pantone, white and black names', () => {
    expect(classifyInk('PANTONE 186 C')).toMatchObject({ kind: 'pantone', coated: true, pantone: 'PANTONE 186 C' });
    expect(classifyInk('pantone 186c')).toMatchObject({ kind: 'pantone', coated: true });
    expect(classifyInk('PANTONE 186 U')).toMatchObject({ kind: 'pantone', coated: false });
    expect(classifyInk('Solid White').kind).toBe('white');
    expect(classifyInk('WHITE').kind).toBe('white');
    expect(classifyInk('solid black')).toMatchObject({ kind: 'pantone', pantone: 'PANTONE Black C' });
    expect(classifyInk('Alpha 1').kind).toBe('unknown');
    expect(classifyInk('Cyan').kind).toBe('process');
  });
});

describe('PSD spot channels', () => {
  for (const rle of [false, true]) {
    it(`reads names, colours and coverage (${rle ? 'RLE' : 'raw'})`, () => {
      const bytes = psdWithSpotChannels(art, { rle });
      const psd = parsePsd(bytes.buffer);
      expect(psd.width).toBe(art.w);
      expect(psd.height).toBe(art.h);
      expect(psd.dpi).toBe(12);
      const spots = psd.extra.filter((e) => !e.isAlpha);
      expect(spots.map((s) => s.name)).toEqual(['PANTONE 186 C', 'black', 'white']);
      expect(spots[0].display.rgb).toEqual([200, 16, 46]);
      const cov = inkCoverage(spots[0].plane, true, 1);
      const expected = art.inks[0].mask.reduce((n, v) => n + (v > 12), 0) / art.inks[0].mask.length;
      expect(cov).toBeCloseTo(expected, 3);
      const rgba = psdToRgba(psd);
      // Centre of the circle shows the Pantone red.
      const i = (Math.round(art.h * 0.36) * art.w + Math.round(art.w / 2)) * 4;
      expect([rgba[i], rgba[i + 1], rgba[i + 2]]).toEqual([200, 16, 46]);
    });
  }
  it('packBits round trips', () => {
    const row = Uint8Array.from([1, 1, 1, 1, 2, 3, 4, 4, 5, ...new Array(200).fill(9)]);
    const packed = packBits(row);
    const psdLike = new Uint8Array(row.length);
    // decode with the reader's PackBits
    return import('../src/analysis/separations.js').then(({ unpackBits }) => {
      unpackBits(packed, 0, packed.length, psdLike, 0, row.length);
      expect([...psdLike]).toEqual([...row]);
    });
  });
});

describe('TIFF spot channels', () => {
  it('finds the inks and overprints them', () => {
    const bytes = tiffWithSpotChannels(art);
    const ifd = UTIF.decode(bytes.buffer)[0];
    UTIF.decodeImage(bytes.buffer, ifd);
    const rgba = new Uint8Array(art.w * art.h * 4).fill(255);
    const meta = {};
    tiffSpots(ifd, rgba, meta);
    expect(meta.separations.source).toBe('tiff-channels');
    expect(meta.separations.inks.map((i) => i.label)).toEqual(['White ink', 'PANTONE 186 C', 'PANTONE Black C']);
    expect(meta.separations.inks[0].coverage).toBeGreaterThan(0.05);
    const i = (Math.round(art.h * 0.36) * art.w + Math.round(art.w / 2)) * 4;
    expect([rgba[i], rgba[i + 1], rgba[i + 2]]).toEqual([200, 16, 46]);
  });
});

describe('PDF spot inks', () => {
  it('lists Separation inks and spots PDF/X-4', async () => {
    const bytes = pdfWithSpotInks();
    const { inks } = await readPdfInks(bytes.buffer);
    expect(inks.sort()).toEqual(['PANTONE 186 C', 'black', 'white'].sort());
  });
});

describe('checkInks', () => {
  const rules = PREFLIGHT_RULES;
  it('passes a clean set', () => {
    const sep = summarizeInks('psd-channels', [{ name: 'PANTONE 186 C', coverage: 0.2 }, { name: 'white', coverage: 0.3 }]);
    expect(checkInks(sep, 'spot', rules).status).toBe('pass');
  });
  it('fails unknown names', () => {
    const sep = summarizeInks('psd-layers', [{ name: 'Layer 1', coverage: 0.2 }, { name: 'PANTONE 186 C', coverage: 0.2 }]);
    const c = checkInks(sep, 'spot', rules);
    expect(c.status).toBe('fail');
    expect(c.detail).toContain('Layer 1');
  });
  it('warns on uncoated and empty inks', () => {
    const sep = summarizeInks('pdf', [{ name: 'PANTONE 186 U', coverage: null }, { name: 'PANTONE 300 C', coverage: 0 }]);
    expect(checkInks(sep, 'spot', rules).status).toBe('warn');
  });
  it('explains missing separations for spot printing', () => {
    expect(checkInks(null, 'spot', rules, { mime: 'image/png' }).detail).toContain("can't hold spot colours");
    expect(checkInks(null, 'process', rules)).toBeNull();
  });
});
