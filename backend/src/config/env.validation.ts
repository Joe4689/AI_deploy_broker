import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  registerDecorator,
  validateSync,
  ValidationOptions,
} from 'class-validator';

export class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  DATABASE_ADMIN_URL!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters' })
  JWT_SECRET!: string;

  // Unit is required: jsonwebtoken reads a bare number string as milliseconds
  @IsString()
  @IsOptional()
  @Matches(/^\d+[smhd]$/, {
    message:
      'JWT_EXPIRES_IN must be a number followed by s, m, h or d (e.g. 15m)',
  })
  JWT_EXPIRES_IN: string = '15m';

  @IsString()
  @IsOptional()
  JWT_ISSUER: string = 'brokeriq-api';

  @IsString()
  @IsOptional()
  JWT_AUDIENCE: string = 'brokeriq-mobile';

  @IsNumber()
  @Min(1)
  @IsOptional()
  REFRESH_TOKEN_TTL_DAYS: number = 30;

  @IsNumber()
  @Min(1)
  @IsOptional()
  LOGIN_MAX_ATTEMPTS: number = 5;

  @IsNumber()
  @Min(1)
  @IsOptional()
  LOGIN_LOCK_MINUTES: number = 15;

  @IsNumber()
  @Min(0)
  @IsOptional()
  TRUST_PROXY: number = 0;

  @IsIn(['development', 'test', 'production'])
  @IsOptional()
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @IsString()
  @IsOptional()
  CORS_ORIGINS?: string;

  @IsNumber()
  @IsOptional()
  PORT: number = 3000;

  @IsString()
  @IsNotEmpty()
  FIELD_ENCRYPTION_KEY!: string;

  @IsString()
  @IsNotEmpty()
  BLIND_INDEX_KEY!: string;

  @IsString()
  @IsOptional()
  SEED_USER_PASSWORD?: string;

  @IsString()
  @IsOptional()
  STORAGE_BUCKET?: string;

  @IsString()
  @IsOptional()
  STORAGE_REGION: string = 'auto';

  @IsString()
  @IsOptional()
  STORAGE_ENDPOINT?: string;

  @IsString()
  @IsOptional()
  STORAGE_ACCESS_KEY_ID?: string;

  @IsString()
  @IsOptional()
  STORAGE_SECRET_ACCESS_KEY?: string;

  @IsBoolean()
  @IsOptional()
  @Transform(({ obj, key }) => parseBooleanFlag(obj[key], false))
  STORAGE_FORCE_PATH_STYLE?: boolean = false;

  @IsBoolean()
  @IsOptional()
  @Transform(({ obj, key }) => parseBooleanFlag(obj[key], true))
  NOTIFICATIONS_SCHEDULER_ENABLED?: boolean = true;

  @IsOptional()
  @Transform(({ obj, key }) => emptyToUndefined(obj[key]))
  @IsHttpUrl()
  M1_URL?: string;

  @IsString()
  @IsOptional()
  @Transform(({ obj, key }) => emptyToUndefined(obj[key]))
  M1_API_TOKEN?: string;

  @Transform(({ obj, key }) => parseTimeoutMs(obj[key], 5000))
  @IsInt()
  @Min(500)
  @Max(30000)
  @IsOptional()
  M1_TIMEOUT_MS: number = 5000;

  // Empty: WhatsApp is off. "simulated" is for tests and a demo without a phone
  @Transform(({ obj, key }) => emptyToUndefined(obj[key]))
  @IsIn(['baileys', 'simulated'])
  @IsOptional()
  WHATSAPP_PROVIDER?: 'baileys' | 'simulated';

  // The WhatsApp logins. Keep this folder private, and out of git and shared backups
  @IsString()
  @IsOptional()
  WHATSAPP_SESSION_DIR: string = '.whatsapp';
}

function emptyToUndefined(raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === '') return undefined;
  return raw;
}

function parseTimeoutMs(raw: unknown, fallback: number): unknown {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return raw;
}

function IsHttpUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isHttpUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid http or https URL`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (value === undefined || value === null) return true;
          if (typeof value !== 'string') return false;
          try {
            const parsed = new URL(value);
            return (
              (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
              Boolean(parsed.hostname)
            );
          } catch {
            return false;
          }
        },
      },
    });
  };
}

/**
 * Reads the raw env value (obj[key]): with enableImplicitConversion the transformed `value`
 * is already Boolean('false') === true, so 'false' would never turn a flag off.
 */
function parseBooleanFlag(raw: unknown, fallback: boolean): unknown {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (raw === true || raw === 'true' || raw === 1 || raw === '1') return true;
  if (raw === false || raw === 'false' || raw === 0 || raw === '0')
    return false;
  return raw;
}

export function validate(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation error: ${errors.toString()}`);
  }

  if (validatedConfig.NODE_ENV === 'production') {
    const checkSsl = (url: string, name: string) => {
      let sslmode: string | null = null;
      try {
        sslmode = new URL(url).searchParams.get('sslmode');
      } catch {
        // unparsable URL: treated as missing sslmode below
      }
      if (
        !sslmode ||
        !['require', 'verify-ca', 'verify-full'].includes(sslmode)
      ) {
        throw new Error(
          `Environment validation error: ${name} must set sslmode=require, verify-ca or verify-full in production`,
        );
      }
    };
    checkSsl(validatedConfig.DATABASE_URL, 'DATABASE_URL');
    checkSsl(validatedConfig.DATABASE_ADMIN_URL, 'DATABASE_ADMIN_URL');

    if (validatedConfig.WHATSAPP_PROVIDER === 'simulated') {
      throw new Error(
        'Environment validation error: WHATSAPP_PROVIDER=simulated is not allowed in production',
      );
    }

    // Behind a TLS-terminating proxy (Railway, a load balancer) req.secure and req.ip are only
    // correct when Express trusts the proxy: with 0 every request fails the HTTPS check and all
    // clients share one throttling bucket
    if (validatedConfig.TRUST_PROXY < 1) {
      throw new Error(
        'Environment validation error: TRUST_PROXY must be at least 1 in production (number of proxy hops)',
      );
    }
  }

  const encBuf = Buffer.from(validatedConfig.FIELD_ENCRYPTION_KEY, 'base64');
  const blindBuf = Buffer.from(validatedConfig.BLIND_INDEX_KEY, 'base64');

  if (encBuf.length !== 32) {
    throw new Error(
      'Environment validation error: FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes (base64)',
    );
  }

  if (blindBuf.length !== 32) {
    throw new Error(
      'Environment validation error: BLIND_INDEX_KEY must decode to exactly 32 bytes (base64)',
    );
  }

  if (encBuf.equals(blindBuf)) {
    throw new Error(
      'Environment validation error: FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be different keys',
    );
  }

  return validatedConfig;
}
