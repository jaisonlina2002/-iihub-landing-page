import { maskIp } from './device-ip';
import { deviceLabel, UNKNOWN_DEVICE_LABEL } from './device-label';

describe('maskIp', () => {
  it('shortens an IPv4 address to its /24, so it cannot single out one host', () => {
    expect(maskIp('203.0.113.42')).toBe('203.0.113.x');
    expect(maskIp('8.8.8.8')).toBe('8.8.8.x');
    expect(maskIp('192.168.1.255')).toBe('192.168.1.x');
  });

  it('shortens an IPv6 address to its /48', () => {
    expect(maskIp('2001:db8:85a3:1234:5678:9abc:def0:1234')).toBe('2001:db8:85a3::');
    expect(maskIp('2001:db8:85a3::1')).toBe('2001:db8:85a3::');
  });

  it('returns nothing for an address it cannot read, rather than passing it through unmasked', () => {
    expect(maskIp('not-an-address')).toBeNull();
    expect(maskIp('999.1.1.1')).toBeNull();
    expect(maskIp('203.0.113')).toBeNull();
    expect(maskIp('')).toBeNull();
    expect(maskIp(undefined)).toBeNull();
    expect(maskIp(null)).toBeNull();
  });
});

describe('deviceLabel', () => {
  it('names the browser and the operating system family', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36')).toBe(
      'Chrome on Windows',
    );
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15')).toBe(
      'Safari on macOS',
    );
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1')).toBe(
      'Safari on iOS',
    );
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36')).toBe(
      'Chrome on Android',
    );
  });

  it('picks the browser that claims to be another one first', () => {
    // Edge and Opera both say "Chrome"; the more specific one must win.
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0')).toBe(
      'Edge on Windows',
    );
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/119.0.0.0 Safari/537.36 OPR/105.0.0.0')).toBe(
      'Opera on Windows',
    );
  });

  it('never names a version, because a version is a fingerprint', () => {
    const label = deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36');
    expect(label).not.toContain('120');
    expect(label).not.toContain('537');
  });

  it('says nothing it does not know', () => {
    expect(deviceLabel('')).toBe(UNKNOWN_DEVICE_LABEL);
    expect(deviceLabel(undefined)).toBe(UNKNOWN_DEVICE_LABEL);
    expect(deviceLabel('SomeUnknownBrowser/1.0')).toBe(UNKNOWN_DEVICE_LABEL);
  });
});
