import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Pool } from 'pg';
import { AuthService } from '../src/auth/auth.service';
import { RefreshTokensRepository } from '../src/auth/repositories/refresh-tokens.repository';
import { SystemPrismaService } from '../src/prisma/system-prisma.service';
import { UsersService } from '../src/users/users.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Auth Rotating Refresh Tokens & Reuse Detection (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let systemPrismaService: SystemPrismaService;
  let usersService: UsersService;
  let refreshTokensRepo: RefreshTokensRepository;
  let authService: AuthService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const rawPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');

  beforeAll(async () => {
    // 1. Find a free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-auth-int-'));
    pg = new EmbeddedPostgres({
      databaseDir: dbDir,
      port,
      persistent: false,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();

    superuserUrl = `postgresql://postgres:password@127.0.0.1:${port}/postgres?schema=public`;
    ownerUrl = `postgresql://brokeriq_owner:${ownerPassword}@127.0.0.1:${port}/postgres?schema=public`;

    // 3. Create brokeriq_owner
    const superuserPool = new Pool({ connectionString: superuserUrl });
    await superuserPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brokeriq_owner') THEN
          CREATE ROLE brokeriq_owner WITH LOGIN PASSWORD '${ownerPassword}' NOSUPERUSER NOBYPASSRLS CREATEROLE;
        END IF;
      END $$;

      GRANT ALL ON DATABASE postgres TO brokeriq_owner;
      GRANT ALL ON SCHEMA public TO brokeriq_owner;
      ALTER SCHEMA public OWNER TO brokeriq_owner;
    `);
    await superuserPool.end();

    // 4. Run migrations
    execSync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: ownerUrl,
      },
      stdio: 'ignore',
    });

    // 5. Seed test brokerage and user
    const ownerPool = new Pool({ connectionString: ownerUrl });
    const passwordHash = await bcrypt.hash(rawPassword, 12);
    await ownerPool.query(`
      INSERT INTO brokerages (id, name, slug, "updatedAt") VALUES
        ('brk-auth-int', 'Auth Test Brokerage', 'auth-test', NOW());

      INSERT INTO users (id, email, "passwordHash", "fullName", role, "brokerageId", "updatedAt") VALUES
        ('usr-auth-int', 'agent.auth@brokeriq.com', '${passwordHash}', 'Auth Agent', 'BROKER', 'brk-auth-int', NOW());
    `);
    await ownerPool.end();

    // 6. Setup services
    const configService = {
      get: (key: string, defaultVal?: unknown) => {
        if (key === 'DATABASE_ADMIN_URL') return ownerUrl;
        if (key === 'JWT_SECRET') return jwtSecret;
        if (key === 'JWT_EXPIRES_IN') return '15m';
        if (key === 'JWT_ISSUER') return 'brokeriq-api';
        if (key === 'JWT_AUDIENCE') return 'brokeriq-mobile';
        if (key === 'REFRESH_TOKEN_TTL_DAYS') return 30;
        if (key === 'LOGIN_MAX_ATTEMPTS') return 5;
        if (key === 'LOGIN_LOCK_MINUTES') return 15;
        return defaultVal;
      },
    } as unknown as ConfigService;

    systemPrismaService = new SystemPrismaService(configService);
    await systemPrismaService.$connect();

    usersService = new UsersService(systemPrismaService);
    refreshTokensRepo = new RefreshTokensRepository(systemPrismaService);

    const jwtService = new JwtService({
      secret: jwtSecret,
      signOptions: {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: 'brokeriq-api',
        audience: 'brokeriq-mobile',
      },
    });

    authService = new AuthService(
      usersService,
      refreshTokensRepo,
      jwtService,
      configService,
    );
  }, 60000);

  afterAll(async () => {
    if (systemPrismaService) {
      await systemPrismaService.onModuleDestroy();
    }
    if (pg) {
      await pg.stop();
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  it('(1) full login -> refresh -> old refresh rejected -> family revoked', async () => {
    // 1. Full login
    const loginResult = await authService.login(
      {
        email: 'agent.auth@brokeriq.com',
        password: rawPassword,
      },
      { ip: '127.0.0.1', userAgent: 'IntegrationTest/1.0' },
    );

    expect(loginResult.accessToken).toBeDefined();
    expect(loginResult.refreshToken).toBeDefined();
    expect(loginResult.expiresIn).toBe(900);
    expect(loginResult.user.email).toBe('agent.auth@brokeriq.com');

    const firstRefreshToken = loginResult.refreshToken;

    // Verify token exists in database and is active
    const tokensInDbBeforeRefresh =
      await systemPrismaService.refreshToken.findMany({
        where: { userId: 'usr-auth-int' },
      });
    expect(tokensInDbBeforeRefresh.length).toBe(1);
    expect(tokensInDbBeforeRefresh[0].revokedAt).toBeNull();
    expect(tokensInDbBeforeRefresh[0].replacedById).toBeNull();
    const familyId = tokensInDbBeforeRefresh[0].familyId;

    // 2. Rotate refresh token (POST /auth/refresh)
    const refreshResult = await authService.refresh(
      {
        refreshToken: firstRefreshToken,
      },
      { ip: '127.0.0.1', userAgent: 'IntegrationTest/1.0' },
    );

    expect(refreshResult.accessToken).toBeDefined();
    expect(refreshResult.refreshToken).toBeDefined();
    expect(refreshResult.refreshToken).not.toBe(firstRefreshToken);

    const secondRefreshToken = refreshResult.refreshToken;

    // Check DB state: old token must be revoked and have replacedById set
    const oldTokenDb = await systemPrismaService.refreshToken.findUnique({
      where: { id: tokensInDbBeforeRefresh[0].id },
    });
    expect(oldTokenDb?.revokedAt).not.toBeNull();
    expect(oldTokenDb?.replacedById).toBeDefined();

    // Check new token belongs to same family and is active
    const newTokenDb = await systemPrismaService.refreshToken.findUnique({
      where: { id: oldTokenDb!.replacedById! },
    });
    expect(newTokenDb?.familyId).toBe(familyId);
    expect(newTokenDb?.revokedAt).toBeNull();

    // 3. Old refresh token presented again -> Reuse detection kicks in!
    await expect(
      authService.refresh({ refreshToken: firstRefreshToken }),
    ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));

    // 4. Family revoked: both first and second tokens must now have revokedAt set!
    const familyTokens = await systemPrismaService.refreshToken.findMany({
      where: { familyId },
    });
    expect(familyTokens.length).toBe(2);
    expect(familyTokens.every((t) => t.revokedAt !== null)).toBe(true);

    // 5. Presenting second token now also fails because the entire family was revoked
    await expect(
      authService.refresh({ refreshToken: secondRefreshToken }),
    ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));
  });

  it('(2) concurrent refresh calls with the same token: loser gets 401 and family is revoked', async () => {
    // 1. Fresh login to get a new family
    const loginResult = await authService.login(
      {
        email: 'agent.auth@brokeriq.com',
        password: rawPassword,
      },
      { ip: '127.0.0.1', userAgent: 'IntegrationTest/1.0' },
    );

    const tokenToRace = loginResult.refreshToken;

    const tokenRecord = await systemPrismaService.refreshToken.findFirst({
      where: { userId: 'usr-auth-int', revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(tokenRecord).not.toBeNull();
    const familyId = tokenRecord!.familyId;

    // 2. Fire two refreshes concurrently with the exact same token
    const results = await Promise.allSettled([
      authService.refresh(
        { refreshToken: tokenToRace },
        { ip: '127.0.0.1', userAgent: 'Racer1' },
      ),
      authService.refresh(
        { refreshToken: tokenToRace },
        { ip: '127.0.0.1', userAgent: 'Racer2' },
      ),
    ]);

    // Exactly one or both rejected (if loser detected reuse, family is revoked and loser rejected with 401)
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected.length).toBeGreaterThanOrEqual(1);

    const loser = rejected[0] as PromiseRejectedResult;
    expect(loser.reason).toBeInstanceOf(UnauthorizedException);
    expect((loser.reason as UnauthorizedException).message).toBe(
      'Invalid refresh token',
    );

    // Assert reuse semantics: loser triggers family revoke -> no token in the family remains live
    const allFamilyTokens = await systemPrismaService.refreshToken.findMany({
      where: { familyId },
    });
    expect(allFamilyTokens.every((t) => t.revokedAt !== null)).toBe(true);
  });

  it('(3) a deactivated brokerage cuts off its users: login and refresh both fail', async () => {
    const session = await authService.login({
      email: 'agent.auth@brokeriq.com',
      password: rawPassword,
    });

    await systemPrismaService.brokerage.update({
      where: { id: 'brk-auth-int' },
      data: { isActive: false },
    });
    try {
      await expect(
        authService.login({
          email: 'agent.auth@brokeriq.com',
          password: rawPassword,
        }),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        authService.refresh({ refreshToken: session.refreshToken }),
      ).rejects.toThrow(UnauthorizedException);
      // JwtStrategy gates on the same effective flag
      const user = await usersService.findById('usr-auth-int');
      expect(user?.isActive).toBe(false);
    } finally {
      await systemPrismaService.brokerage.update({
        where: { id: 'brk-auth-int' },
        data: { isActive: true },
      });
    }
  });

  it('(4) the database refuses to store an email with capitals', async () => {
    await expect(
      systemPrismaService.user.update({
        where: { id: 'usr-auth-int' },
        data: { email: 'Agent.Auth@BrokerIQ.com' },
      }),
    ).rejects.toThrow(/users_email_lowercase/);
  });
});
