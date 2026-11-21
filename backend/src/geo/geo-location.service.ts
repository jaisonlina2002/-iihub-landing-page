import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import maxmind, { type CityResponse, type Reader } from 'maxmind';

/**
 * "Chennai, Tamil Nadu, IN" for a session or a sign-in, as account pages on Google
 * and LinkedIn show it.
 *
 * Privacy (DPDP Act: use only what the feature needs): the city is worked out when
 * the page is read, from the SHORTENED network the server already keeps
 * ("49.205.12.x", "2401:4900:1c::"), never from a full address, and nothing new
 * is stored. A whole /24 or /48 block sits in one place, so the city is the same.
 *
 * The lookup is offline, on our own server: the DB-IP "IP to City Lite" database
 * (CC BY 4.0, credited where cities are shown), read from GEOIP_DB_PATH. No address
 * leaves the server. When the file is missing (a local checkout, a failed download
 * at build time) every lookup answers null and the screen shows the network.
 */
@Injectable()
export class GeoLocationService implements OnModuleInit {
  private readonly logger = new Logger(GeoLocationService.name);
  private reader: Reader<CityResponse> | null = null;

  async onModuleInit(): Promise<void> {
    const path = process.env.GEOIP_DB_PATH;
    if (!path) return;
    try {
      this.reader = await maxmind.open<CityResponse>(path);
    } catch (error) {
      this.logger.warn(`geoip.unavailable path=${path} ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  /** Lets a test (or another loader) hand in a reader. */
  useReader(reader: Pick<Reader<CityResponse>, 'get'> | null): void {
    this.reader = reader as Reader<CityResponse> | null;
  }

  /** City, region and country code for a shortened network; null when unknown. */
  locate(masked: string | null | undefined): string | null {
    const parts = this.locateParts(masked);
    if (!parts) return null;
    const { city, region, countryCode } = parts;
    const list = [city, region !== city ? region : undefined, countryCode].filter(
      (part): part is string => !!part,
    );
    return list.length ? list.join(', ') : null;
  }

  /**
   * The same place, but in parts, with the country NAME rather than its code.
   * The screen shows the code (it is short); an email says the country in
   * words, because "Madurai, Tamil Nadu, IN" reads like a code to anyone who
   * does not know it.
   */
  locateParts(masked: string | null | undefined): GeoPlace | null {
    if (!this.reader || !masked) return null;
    const ip = toLookupAddress(masked);
    if (!ip) return null;
    let found: CityResponse | null;
    try {
      found = this.reader.get(ip);
    } catch {
      return null;
    }
    if (!found) return null;
    const city = found.city?.names?.en ?? null;
    const region = found.subdivisions?.[0]?.names?.en ?? null;
    const countryCode = found.country?.iso_code ?? null;
    const country = found.country?.names?.en ?? null;
    if (!city && !region && !countryCode && !country) return null;
    return { city, region, country, countryCode };
  }
}

/** A place, in words. Every part may be null when the database does not know it. */
export interface GeoPlace {
  city: string | null;
  region: string | null;
  /** The country in words ("India"). */
  country: string | null;
  /** The country in letters ("IN"). */
  countryCode: string | null;
}

/** "49.205.12.x" -> "49.205.12.0"; an IPv6 prefix ("2401:4900:1c::") is already an address. */
export function toLookupAddress(masked: string): string | null {
  const value = masked.trim();
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.x$/.test(value)) return value.replace(/x$/, '0');
  if (/^[0-9a-fA-F:]+::$/.test(value)) return value;
  return null;
}
