import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { buildOrderZip, validateCustomer } from '../src/order/orderPackage.js';

const png = 'data:image/png;base64,iVBORw0KGgo=';

describe('order package', () => {
  it('bundles order.json, artwork and proofs', () => {
    const { zip, json } = buildOrderZip({
      customer: { name: 'A', email: 'a@example.com' },
      deck: { shapeId: 'std-8', shapeName: '8.00" Standard' },
      print: { method: 'digital', colorMode: 'spot', quantity: 50 },
      review: { status: 'pass', printReady: true, checks: [] },
      files: { artwork: { name: 'art.png', bytes: new Uint8Array([1, 2, 3]) }, proofs: [{ name: 'graphic.png', dataUrl: png }] },
    });
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['artwork/art.png', 'order.json', 'proofs/graphic.png']);
    expect(JSON.parse(strFromU8(files['order.json'])).print.colorMode).toBe('spot');
    expect(json.schemaVersion).toBe(1);
  });
  it('validates the customer', () => {
    expect(validateCustomer({ name: '', email: 'x' })).toHaveProperty('email');
    expect(validateCustomer({ name: 'A', email: 'a@b.co' })).toEqual({});
  });
});
