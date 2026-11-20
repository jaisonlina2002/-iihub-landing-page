/**
 * Turns a device's network address into something a person can recognise
 * without it pointing at one address (M2-6-12A, TC_LOGIN_001).
 *
 * IPv4 is shortened to a /24 ("203.0.113.x") and IPv6 to a /48. Both are
 * coarse: a /24 is a network of up to 256 addresses and a /48 is a site, so
 * the result cannot single out a connection the way a full address can.
 *
 * The full address stays in audit_log, where it already lives for security
 * investigations. It is never written to a device row and never sent to a
 * browser.
 */

/** The longest IPv6 literal is 45 characters. */
export const MAX_MASKED_IP_LENGTH = 45;

/**
 * Masks an IPv4 or IPv6 address. Anything that is not a recognisable address
 * is returned as null rather than passed through: an unmasked value would
 * defeat the masking, so a value we cannot understand is not shown at all.
 */
export function maskIp(ip: string | undefined | null): string | null {
  if (!ip) return null;
  const value = ip.trim();
  if (!value) return null;

  // IPv4: four dotted decimal octets.
  const v4 = value.split('.');
  if (v4.length === 4) {
    const octets = v4.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    // The last octet identifies the host inside its /24, so it is the one that
    // goes.
    return `${octets[0]}.${octets[1]}.${octets[2]}.x`;
  }

  // IPv6: eight hextets, or fewer with "::" standing in for a run of zeros.
  if (!value.includes(':')) return null;
  const [head, tail] = value.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail !== undefined && tail ? tail.split(':') : [];
  const all = [...headParts, ...tailParts];
  if (all.length === 0 || all.length > 8) return null;
  if (tail === undefined && all.length !== 8) return null;
  if (!all.every((part) => /^[0-9a-fA-F]{1,4}$/.test(part))) return null;

  // A /48 keeps the first three hextets and masks the rest. Written as
  // "xxxx:xxxx:xxxx::" so it reads as a prefix, the way a /24 reads as
  // "203.0.113.x".
  const kept = [...headParts].slice(0, 3);
  while (kept.length < 3) kept.push('0');
  return `${kept.join(':')}::`;
}
