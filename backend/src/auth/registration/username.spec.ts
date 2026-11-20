/// <reference types="jest" />

import { generateUsername } from './registration.service';

// Unit-only (M2-4-01): the helper is pure apart from the duplicate check,
// which every case injects as a fake - no database, no Nest module.
// The migration backfill (20261013174536_sprint4_foundation_schema) runs
// the same rule in SQL, so these cases document both sides.
describe('generateUsername (M2-4-01 helper)', () => {
  const never = async (): Promise<boolean> => false;

  it('normal name -> first.last, lower-case', async () => {
    await expect(generateUsername('Aakash', 'S', never)).resolves.toBe('aakash.s');
    await expect(generateUsername('Ada', 'Lovelace', never)).resolves.toBe(
      'ada.lovelace',
    );
  });

  it('symbols are stripped; a name that would not start with a letter gets the u prefix', async () => {
    // "Oscar Wilde": the accented character is dropped, the rest survives.
    await expect(generateUsername('O\u00e9scar', 'Wilde', never)).resolves.toBe(
      'oscar.wilde',
    );
    // Digits only -> the handle must still start with a letter.
    await expect(generateUsername('42', null, never)).resolves.toBe('u42');
  });

  it('short name is padded to at least 3 characters', async () => {
    await expect(generateUsername('Al', null, never)).resolves.toBe('al0');
    await expect(generateUsername('X', null, never)).resolves.toBe('x00');
    await expect(generateUsername('', null, never)).resolves.toBe('u00');
  });

  it('appends 2, 3, ... while the candidate is taken', async () => {
    const taken = new Set(['ada.lovelace', 'ada.lovelace2']);
    const isTaken = async (candidate: string): Promise<boolean> =>
      taken.has(candidate);

    await expect(generateUsername('Ada', 'Lovelace', isTaken)).resolves.toBe(
      'ada.lovelace3',
    );
    await expect(generateUsername('Ada', 'Lovelace', never)).resolves.toBe(
      'ada.lovelace',
    );
  });
});
