import * as sharpModule from 'sharp';

/**
 * sharp is a CommonJS module whose export is the function itself. The service
 * builds to CommonJS (without esModuleInterop), where the namespace import IS
 * that function; the test runner loads it as ESM, where it sits on `default`.
 * This one place resolves both, so every caller just imports `sharp`.
 */
type Sharp = typeof import('sharp');
const loaded = sharpModule as unknown as Sharp & { default?: Sharp };
const sharp: Sharp = loaded.default ?? loaded;

export default sharp;
