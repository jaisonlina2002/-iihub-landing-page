/// <reference types="jest" />

import { GeoLocationService, toLookupAddress } from './geo-location.service';

/**
 * The city for a session comes from the SHORTENED network only, and a missing
 * database means "unknown", never an error.
 */
describe('GeoLocationService', () => {
  const asked: string[] = [];
  const reader = {
    get: (ip: string) => {
      asked.push(ip);
      if (ip === '49.205.12.0') {
        return { city: { names: { en: 'Chennai' } }, subdivisions: [{ names: { en: 'Tamil Nadu' } }], country: { iso_code: 'IN' } };
      }
      if (ip === '2401:4900:1c::') return { country: { iso_code: 'IN' } };
      if (ip === '10.0.0.0') throw new Error('bad address');
      return null;
    },
  };

  beforeEach(() => {
    asked.length = 0;
  });

  it('turns a shortened network into a lookup address, and refuses anything else', () => {
    expect(toLookupAddress('49.205.12.x')).toBe('49.205.12.0');
    expect(toLookupAddress('2401:4900:1c::')).toBe('2401:4900:1c::');
    // A full address is never looked up: only the shortened network leaves the session table.
    expect(toLookupAddress('49.205.12.34')).toBeNull();
    expect(toLookupAddress('not an address')).toBeNull();
  });

  it('answers city, region and country for an IPv4 network, and what it knows for IPv6', () => {
    const geo = new GeoLocationService();
    geo.useReader(reader as never);
    expect(geo.locate('49.205.12.x')).toBe('Chennai, Tamil Nadu, IN');
    expect(asked).toEqual(['49.205.12.0']);
    expect(geo.locate('2401:4900:1c::')).toBe('IN');
  });

  it('says unknown (null) for no network, an unknown network, a reader error or no database', () => {
    const geo = new GeoLocationService();
    expect(geo.locate('49.205.12.x')).toBeNull(); // no database loaded
    geo.useReader(reader as never);
    expect(geo.locate(null)).toBeNull();
    expect(geo.locate('203.0.113.x')).toBeNull();
    expect(geo.locate('10.0.0.x')).toBeNull();
  });

  it('starts without a database when GEOIP_DB_PATH is unset or the file is missing', async () => {
    const before = process.env.GEOIP_DB_PATH;
    try {
      delete process.env.GEOIP_DB_PATH;
      const none = new GeoLocationService();
      await none.onModuleInit();
      expect(none.locate('49.205.12.x')).toBeNull();

      process.env.GEOIP_DB_PATH = '/no/such/file.mmdb';
      const missing = new GeoLocationService();
      await expect(missing.onModuleInit()).resolves.toBeUndefined();
      expect(missing.locate('49.205.12.x')).toBeNull();
    } finally {
      if (before === undefined) delete process.env.GEOIP_DB_PATH;
      else process.env.GEOIP_DB_PATH = before;
    }
  });
});
