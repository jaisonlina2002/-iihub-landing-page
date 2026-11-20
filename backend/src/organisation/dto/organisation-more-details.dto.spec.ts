import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { BUSINESS_MODELS, FUNDING_STAGES } from '../organisation.constants';
import { OrganisationProfileDto } from './organisation-profile.dto';

const ok = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(OrganisationProfileDto, body))).length === 0;

describe('OrganisationProfileDto: mission, offerings, more details and links', () => {
  it('accepts a full, well-formed set', async () => {
    expect(
      await ok({
        mission: 'Make farming easier for small growers.',
        offerings: 'Crop-scouting robots, a mobile app and yearly field audits.',
        pincode: '600001',
        contactPhone: '9876543210',
        twitterUrl: 'https://x.com/acme',
        instagramUrl: 'https://instagram.com/acme',
        youtubeUrl: 'https://youtube.com/@acme',
        applyUrl: 'https://acme.in/careers',
        fundingStage: FUNDING_STAGES[2],
        businessModel: BUSINESS_MODELS[0],
        affiliation: 'Anna University',
      }),
    ).toBe(true);
  });

  it('treats an empty string as "clear it", for every new field', () => {
    const dto = plainToInstance(OrganisationProfileDto, {
      mission: '',
      offerings: ' ',
      pincode: '',
      contactPhone: '',
      twitterUrl: '',
      applyUrl: '',
      fundingStage: '',
    });
    expect(dto.mission).toBeNull();
    expect(dto.offerings).toBeNull();
    expect(dto.pincode).toBeNull();
    expect(dto.contactPhone).toBeNull();
    expect(dto.twitterUrl).toBeNull();
    expect(dto.applyUrl).toBeNull();
    expect(dto.fundingStage).toBeNull();
  });

  it('refuses a PIN code that is not 6 digits', async () => {
    for (const pincode of ['60001', '6000011', 'ABCDEF', '600 001']) {
      expect(await ok({ pincode })).toBe(false);
    }
  });

  it('refuses a phone that is not a 10-digit Indian mobile number', async () => {
    for (const contactPhone of ['12345', '0123456789', '98765432101', '+919876543210', '98765 43210']) {
      expect(await ok({ contactPhone })).toBe(false);
    }
  });

  it('refuses links without http(s), and over-long text', async () => {
    for (const body of [
      { twitterUrl: 'x.com/acme' },
      { instagramUrl: 'javascript:alert(1)' },
      { youtubeUrl: 'ftp://youtube.com/acme' },
      { applyUrl: 'acme.in/careers' },
      { mission: 'x'.repeat(501) },
      { offerings: 'x'.repeat(1001) },
      { affiliation: 'x'.repeat(151) },
    ]) {
      expect(await ok(body)).toBe(false);
    }
  });

  it('refuses a funding stage or business model that is not on the list', async () => {
    expect(await ok({ fundingStage: 'Unicorn' })).toBe(false);
    expect(await ok({ businessModel: 'Whatever' })).toBe(false);
  });

  it('leaves a field alone when it is not sent', async () => {
    const dto = plainToInstance(OrganisationProfileDto, { about: 'x' });
    expect(dto.mission).toBeUndefined();
    expect(dto.pincode).toBeUndefined();
    expect(await validate(dto)).toHaveLength(0);
  });
});
