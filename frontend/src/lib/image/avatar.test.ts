import {
  AVATAR_ERRORS,
  AVATAR_MAX_FILE_BYTES,
  squareCrop,
  validateAvatarFile,
} from './avatar';

describe('validateAvatarFile', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s', (type) => {
    expect(validateAvatarFile({ type, size: 1024 })).toBeNull();
  });

  it.each(['image/svg+xml', 'image/gif', 'application/pdf', ''])(
    'rejects %s',
    (type) => {
      expect(validateAvatarFile({ type, size: 1024 })).toBe(AVATAR_ERRORS.type);
    },
  );

  it('rejects a file over the size limit and accepts one exactly at it', () => {
    expect(
      validateAvatarFile({ type: 'image/png', size: AVATAR_MAX_FILE_BYTES + 1 }),
    ).toBe(AVATAR_ERRORS.size);
    expect(
      validateAvatarFile({ type: 'image/png', size: AVATAR_MAX_FILE_BYTES }),
    ).toBeNull();
  });
});

describe('squareCrop', () => {
  it('centres a landscape picture', () => {
    expect(squareCrop(800, 600)).toEqual({ sx: 100, sy: 0, side: 600 });
  });

  it('centres a portrait picture', () => {
    expect(squareCrop(600, 800)).toEqual({ sx: 0, sy: 100, side: 600 });
  });

  it('keeps a square picture whole', () => {
    expect(squareCrop(500, 500)).toEqual({ sx: 0, sy: 0, side: 500 });
  });
});
