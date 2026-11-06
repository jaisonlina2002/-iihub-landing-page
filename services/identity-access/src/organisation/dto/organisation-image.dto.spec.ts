import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ORG_IMAGE_LIMITS } from '../organisation.constants';
import { OrganisationCoverDto, OrganisationLogoDto } from './organisation-image.dto';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

async function errorsFor<T extends object>(cls: new () => T, body: unknown) {
  return validate(plainToInstance(cls, body));
}

describe('organisation logo and cover DTOs', () => {
  it('accepts a small PNG, JPEG or WebP data URL', async () => {
    for (const mime of ['png', 'jpeg', 'webp']) {
      expect(await errorsFor(OrganisationLogoDto, { image: `data:image/${mime};base64,AAAA` })).toHaveLength(0);
    }
    expect(await errorsFor(OrganisationCoverDto, { image: PNG })).toHaveLength(0);
  });

  it('accepts null and an empty value, which both remove the image', async () => {
    expect(await errorsFor(OrganisationLogoDto, { image: null })).toHaveLength(0);
    const empty = plainToInstance(OrganisationLogoDto, { image: '' });
    expect(empty.image).toBeNull();
    expect(await validate(empty)).toHaveLength(0);
  });

  it('refuses a link, an SVG and anything that is not an image data URL', async () => {
    for (const image of [
      'https://example.com/logo.png',
      'data:image/svg+xml;base64,AAAA',
      'data:text/html;base64,AAAA',
      'javascript:alert(1)',
      'preset:blue',
    ]) {
      expect(await errorsFor(OrganisationLogoDto, { image })).not.toHaveLength(0);
      expect(await errorsFor(OrganisationCoverDto, { image })).not.toHaveLength(0);
    }
  });

  it('caps the size: a logo is smaller than a cover', async () => {
    const body = (n: number) => `data:image/png;base64,${'A'.repeat(n)}`;
    const justOverLogo = body(ORG_IMAGE_LIMITS.LOGO_MAX_CHARS);
    expect(await errorsFor(OrganisationLogoDto, { image: justOverLogo })).not.toHaveLength(0);
    expect(await errorsFor(OrganisationCoverDto, { image: justOverLogo })).toHaveLength(0);
    const overCover = body(ORG_IMAGE_LIMITS.COVER_MAX_CHARS);
    expect(await errorsFor(OrganisationCoverDto, { image: overCover })).not.toHaveLength(0);
  });
});
