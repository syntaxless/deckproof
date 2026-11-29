import { describe, it, expect } from 'vitest';
import { encryptShapes, unlockShapes } from '../src/config/privateShapes.js';
import { addPrivateShapes, SHAPES, SHAPE_FAMILIES } from '../src/config/shapes.js';

describe('private shape codes', () => {
  it('unlocks only with the right code (case and spaces ignored)', async () => {
    const entry = await encryptShapes('ACME-2027', { label: 'Acme', shapes: [{ type: 'standard', id: 'acme-8.25', width: 8.25, name: 'Acme 8.25"' }] });
    expect(await unlockShapes('wrong', [entry])).toBeNull();
    const payload = await unlockShapes(' acme-2027 ', [entry]);
    expect(payload.label).toBe('Acme');
    const added = addPrivateShapes(payload.shapes);
    expect(added[0].id).toBe('private-acme-8.25');
    expect(added[0].family).toBe('Private');
    expect(SHAPES.some((s) => s.id === 'private-acme-8.25')).toBe(true);
    expect(SHAPE_FAMILIES).toContain('Private');
    expect(addPrivateShapes(payload.shapes)).toHaveLength(0); // no duplicates
  });
});
