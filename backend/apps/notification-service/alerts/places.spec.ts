import { describe, expect, it } from '@jest/globals';

import { knownCity, resolvePlace, stateOf } from './places';

describe('places', () => {
  it('knows the different names of a city and its state', () => {
    for (const name of ['Trichy', 'Tiruchirappalli', 'tiruchi', 'TRICHY']) expect(knownCity(name)).toEqual({ city: 'trichy', state: 'tamil nadu' });
    expect(knownCity('Bangalore')).toEqual({ city: 'bengaluru', state: 'karnataka' });
    expect(knownCity('Atlantis')).toBeNull();
    expect(stateOf('Tamilnadu')).toBe('tamil nadu');
    expect(stateOf('Pondicherry')).toBe('puducherry');
  });

  it('reads a free-text location', () => {
    expect(resolvePlace('Chennai, Tamil Nadu')).toEqual({ city: 'chennai', state: 'tamil nadu' });
    expect(resolvePlace('IIT Madras, Chennai')).toEqual({ city: 'chennai', state: 'tamil nadu' });
    expect(resolvePlace('Tamil Nadu')).toEqual({ city: null, state: 'tamil nadu' });
    expect(resolvePlace('Remote - Pune')).toEqual({ city: 'pune', state: 'maharashtra' });
    expect(resolvePlace('Chennai campus')).toEqual({ city: 'chennai', state: 'tamil nadu' });
  });

  it('gives nothing for a place it does not know, or nothing at all', () => {
    expect(resolvePlace('Block C, Room 12')).toEqual({ city: null, state: null });
    expect(resolvePlace('')).toEqual({ city: null, state: null });
    expect(resolvePlace(null)).toEqual({ city: null, state: null });
  });
});
