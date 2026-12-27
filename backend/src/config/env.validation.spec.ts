import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { validate } from './env.validation';

describe('env validation: JWT_EXPIRES_IN', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    DATABASE_ADMIN_URL: 'postgresql://o:p@localhost:5432/db',
    JWT_SECRET: randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
  };

  it.each(['30s', '15m', '1h', '7d'])('accepts %s', (value) => {
    expect(validate({ ...base, JWT_EXPIRES_IN: value }).JWT_EXPIRES_IN).toBe(
      value,
    );
  });

  it.each(['900', '1 day', '15min', ''])('rejects %j', (value) => {
    expect(() => validate({ ...base, JWT_EXPIRES_IN: value })).toThrow(
      /JWT_EXPIRES_IN/,
    );
  });
});

describe('env validation: bounds and production rules', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@db:5432/app?sslmode=require',
    DATABASE_ADMIN_URL: 'postgresql://o:p@db:5432/app?sslmode=verify-full',
    JWT_SECRET: randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
  };
  const prod = { ...base, NODE_ENV: 'production', TRUST_PROXY: '1' };

  it.each([
    ['LOGIN_MAX_ATTEMPTS', '0'],
    ['LOGIN_LOCK_MINUTES', '0'],
    ['REFRESH_TOKEN_TTL_DAYS', '0'],
    ['TRUST_PROXY', '-1'],
  ])('rejects %s=%s', (key, value) => {
    expect(() => validate({ ...base, [key]: value })).toThrow(new RegExp(key));
  });

  it('accepts a production config behind one proxy hop', () => {
    expect(validate(prod).TRUST_PROXY).toBe(1);
  });

  it('rejects production with TRUST_PROXY=0 (every request would fail the HTTPS check)', () => {
    expect(() => validate({ ...prod, TRUST_PROXY: '0' })).toThrow(
      /TRUST_PROXY must be at least 1/,
    );
  });

  it('refuses simulated WhatsApp in production only', () => {
    const simulated = { WHATSAPP_PROVIDER: 'simulated' };
    expect(validate({ ...base, ...simulated }).WHATSAPP_PROVIDER).toBe(
      'simulated',
    );
    expect(() => validate({ ...prod, ...simulated })).toThrow(
      /WHATSAPP_PROVIDER=simulated/,
    );
  });

  it('leaves WhatsApp off when WHATSAPP_PROVIDER is empty', () => {
    expect(
      validate({ ...base, WHATSAPP_PROVIDER: '' }).WHATSAPP_PROVIDER,
    ).toBeUndefined();
  });

  it('accepts sslmode=verify-ca in production', () => {
    expect(() =>
      validate({
        ...prod,
        DATABASE_URL: 'postgresql://u:p@db:5432/app?sslmode=verify-ca',
      }),
    ).not.toThrow();
  });

  it.each([
    'postgresql://u:p@db:5432/app',
    'postgresql://u:p@db:5432/app?sslmode=disable',
    'postgresql://u:p@db:5432/app?application_name=sslmode=require',
  ])('rejects %s in production', (url) => {
    expect(() => validate({ ...prod, DATABASE_URL: url })).toThrow(
      /DATABASE_URL must set sslmode/,
    );
  });
});

describe('env validation: boolean flags', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    DATABASE_ADMIN_URL: 'postgresql://o:p@localhost:5432/db',
    JWT_SECRET: randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
  };

  it.each([
    ['NOTIFICATIONS_SCHEDULER_ENABLED', undefined, true],
    ['NOTIFICATIONS_SCHEDULER_ENABLED', 'false', false],
    ['NOTIFICATIONS_SCHEDULER_ENABLED', '0', false],
    ['NOTIFICATIONS_SCHEDULER_ENABLED', 'true', true],
    ['STORAGE_FORCE_PATH_STYLE', undefined, false],
    ['STORAGE_FORCE_PATH_STYLE', 'false', false],
    ['STORAGE_FORCE_PATH_STYLE', 'true', true],
  ])('%s=%j -> %s', (key, value, expected) => {
    const config = value === undefined ? base : { ...base, [key]: value };
    expect(validate(config)[key as keyof ReturnType<typeof validate>]).toBe(
      expected,
    );
  });

  it('rejects a value that is not a boolean', () => {
    expect(() =>
      validate({ ...base, NOTIFICATIONS_SCHEDULER_ENABLED: 'maybe' }),
    ).toThrow(/NOTIFICATIONS_SCHEDULER_ENABLED/);
  });
});

describe('env validation: M1 configuration', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    DATABASE_ADMIN_URL: 'postgresql://o:p@localhost:5432/db',
    JWT_SECRET: randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
  };

  it('defaults M1_TIMEOUT_MS to 5000 and allows M1_URL / M1_API_TOKEN to be omitted or empty', () => {
    const omitted = validate(base);
    expect(omitted.M1_URL).toBeUndefined();
    expect(omitted.M1_API_TOKEN).toBeUndefined();
    expect(omitted.M1_TIMEOUT_MS).toBe(5000);

    const empty = validate({
      ...base,
      M1_URL: '',
      M1_API_TOKEN: '',
      M1_TIMEOUT_MS: '',
    });
    expect(empty.M1_URL).toBeUndefined();
    expect(empty.M1_API_TOKEN).toBeUndefined();
    expect(empty.M1_TIMEOUT_MS).toBe(5000);
  });

  it.each([
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'https://m1.internal.example/prefix',
  ])('accepts valid M1_URL %s', (url) => {
    expect(validate({ ...base, M1_URL: url }).M1_URL).toBe(url);
  });

  it.each(['ftp://localhost:8000', 'localhost:8000', 'not-a-url', '   '])(
    'rejects invalid M1_URL %j',
    (url) => {
      expect(() => validate({ ...base, M1_URL: url })).toThrow(/M1_URL/);
    },
  );

  it.each([
    ['500', 500],
    ['30000', 30000],
    ['7500', 7500],
  ])('accepts M1_TIMEOUT_MS=%s -> %d', (raw, expected) => {
    expect(validate({ ...base, M1_TIMEOUT_MS: raw }).M1_TIMEOUT_MS).toBe(
      expected,
    );
  });

  it.each(['499', '30001', '1500.5', 'abc'])(
    'rejects invalid M1_TIMEOUT_MS=%j',
    (raw) => {
      expect(() => validate({ ...base, M1_TIMEOUT_MS: raw })).toThrow(
        /M1_TIMEOUT_MS/,
      );
    },
  );
});
