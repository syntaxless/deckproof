import { describe, it, expect } from 'vitest';
import { BRANDS, pickBrand } from '../src/config/brands.js';

describe('pickBrand', () => {
  it('uses ?brand= first', () => {
    expect(pickBrand({ query: '?brand=apex', fallback: 'point' })).toBe('apex');
  });
  it('ignores unknown brands', () => {
    expect(pickBrand({ query: '?brand=nope', fallback: 'apex' })).toBe('apex');
    expect(pickBrand({ fallback: 'nope' })).toBe('point');
  });
  it('matches hostnames and subdomains', () => {
    BRANDS.apex.hosts.push('example-apex.test');
    try {
      expect(pickBrand({ hostname: 'proof.example-apex.test' })).toBe('apex');
      expect(pickBrand({ hostname: 'other.test' })).toBe('point');
    } finally { BRANDS.apex.hosts.pop(); }
  });
});
