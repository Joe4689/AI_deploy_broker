import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { SystemPrismaService } from '../src/prisma/system-prisma.service';

describe('App & Security Hardening (e2e)', () => {
  let app: INestApplication;

  const mockPrismaService = {
    $connect: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    $disconnect: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  };

  const mockSystemPrismaService = {
    $connect: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    $disconnect: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    user: {
      findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      update: jest.fn<() => Promise<null>>().mockResolvedValue(null),
    },
    refreshToken: {
      create: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      update: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      updateMany: jest
        .fn<() => Promise<{ count: number }>>()
        .mockResolvedValue({ count: 0 }),
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .overrideProvider(SystemPrismaService)
      .useValue(mockSystemPrismaService)
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Security Headers', () => {
    it('GET /api/v1/health responds with security headers (HSTS, x-content-type-options, x-frame-options)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(200);

      expect(res.body).toEqual({ status: 'ok' });
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['strict-transport-security']).toContain(
        'max-age=31536000',
      );
      expect(res.headers['strict-transport-security']).toContain(
        'includeSubDomains',
      );
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    });
  });

  describe('Unknown Routes', () => {
    it('GET /api/v1/unknown-route returns 404 JSON', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/unknown-route')
        .expect(404);

      expect(res.body).toEqual({
        statusCode: 404,
        message: 'Cannot GET /api/v1/unknown-route',
        error: 'Not Found',
      });
    });
  });

  describe('Body Size Limits', () => {
    it('POST with oversize body returns 413 Payload Too Large', async () => {
      const largePayload = {
        email: 'oversize@brokeriq.com',
        password: 'a'.repeat(105 * 1024), // > 100kb limit
      };

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(largePayload);

      expect(res.status).toBe(413);
    });
  });
});
