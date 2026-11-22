import {
  OPENSEARCH_DEFAULT_COOLDOWN_MS,
  OPENSEARCH_DEFAULT_INDEX_PREFIX,
  OPENSEARCH_DEFAULT_REPLICAS,
  OPENSEARCH_DEFAULT_TIMEOUT_MS,
  describeOpenSearchConfig,
  openSearchConfig,
} from './opensearch.config';

describe('openSearchConfig', () => {
  it('is off when OPENSEARCH_URL is unset or empty', () => {
    expect(openSearchConfig({})).toBeNull();
    expect(openSearchConfig({ OPENSEARCH_URL: '  ' })).toBeNull();
  });

  it('reads a URL and keeps the defaults', () => {
    const config = openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200/' });

    expect(config).toEqual({
      url: 'https://search.internal:9200',
      username: null,
      password: null,
      timeoutMs: OPENSEARCH_DEFAULT_TIMEOUT_MS,
      bulkTimeoutMs: 10_000,
      failureThreshold: 5,
      cooldownMs: OPENSEARCH_DEFAULT_COOLDOWN_MS,
      tlsInsecure: false,
      ca: null,
      indexPrefix: OPENSEARCH_DEFAULT_INDEX_PREFIX,
      replicas: OPENSEARCH_DEFAULT_REPLICAS,
    });
  });

  it('takes credentials from the environment or the URL', () => {
    const fromEnv = openSearchConfig({
      OPENSEARCH_URL: 'https://search.internal:9200',
      OPENSEARCH_USERNAME: 'search',
      OPENSEARCH_PASSWORD: 'secret',
    });
    const fromUrl = openSearchConfig({ OPENSEARCH_URL: 'https://search:pw@search.internal:9200' });

    expect(fromEnv).toMatchObject({ username: 'search', password: 'secret' });
    expect(fromUrl).toMatchObject({ username: 'search', password: 'pw' });
  });

  it('refuses half a credential pair', () => {
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_USERNAME: 'search' }),
    ).toThrow(/both OPENSEARCH_USERNAME and OPENSEARCH_PASSWORD/);
  });

  it.each([
    ['http://', 'ftp://search.internal:9200'],
    ['https://', 'search.internal:9200'],
  ])('refuses %s-invalid URLs', (_name, url) => {
    expect(() => openSearchConfig({ OPENSEARCH_URL: url })).toThrow(/valid URL|http or https/);
  });

  it('refuses a path, query string or fragment in the base URL', () => {
    expect(() => openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200/opensearch' })).toThrow(/path/);
    expect(() => openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200?x=1' })).toThrow(/query/);
    expect(() => openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200#x' })).toThrow(/query/);
  });

  it('validates numeric settings instead of guessing', () => {
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_TIMEOUT_MS: 'soon' }),
    ).toThrow(/whole number/);
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_BULK_TIMEOUT_MS: '5' }),
    ).toThrow(/between/);
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_FAILURE_THRESHOLD: '0' }),
    ).toThrow(/between/);
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_COOLDOWN_MS: '9999999' }),
    ).toThrow(/between/);
  });

  it('parses the TLS flags strictly', () => {
    const config = openSearchConfig({ OPENSEARCH_URL: 'http://search.internal:9200', OPENSEARCH_TLS_INSECURE: 'true' });
    expect(config?.tlsInsecure).toBe(true);
    expect(() =>
      openSearchConfig({ OPENSEARCH_URL: 'https://search.internal:9200', OPENSEARCH_TLS_INSECURE: 'maybe' }),
    ).toThrow(/true or false/);
  });

  it('validates the index prefix', () => {
    expect(openSearchConfig({ OPENSEARCH_URL: 'https://x:9200', OPENSEARCH_INDEX_PREFIX: 'i2hub-test' })?.indexPrefix).toBe(
      'i2hub-test',
    );
    expect(() => openSearchConfig({ OPENSEARCH_URL: 'https://x:9200', OPENSEARCH_INDEX_PREFIX: 'I2HUB' })).toThrow(
      /OPENSEARCH_INDEX_PREFIX/,
    );
  });

  it('never prints the password', () => {
    const config = openSearchConfig({
      OPENSEARCH_URL: 'https://search.internal:9200',
      OPENSEARCH_USERNAME: 'search',
      OPENSEARCH_PASSWORD: 'super-secret',
    });
    expect(describeOpenSearchConfig(config!)).not.toContain('super-secret');
    expect(describeOpenSearchConfig(config!)).toContain('user=search');
  });
});
