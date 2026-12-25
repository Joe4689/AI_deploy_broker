import { describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClsService } from 'nestjs-cls';
import { PrismaService } from './prisma.service';
import { SystemPrismaService } from './system-prisma.service';

// Pools connect lazily, so these services can be built without a database.
const config = {
  get: () => 'postgresql://user:pass@127.0.0.1:1/db',
} as unknown as ConfigService;

describe('database pool error handling', () => {
  it.each([
    ['PrismaService', () => new PrismaService(config, {} as ClsService)],
    ['SystemPrismaService', () => new SystemPrismaService(config)],
  ])('%s logs an idle connection error instead of crashing', (_name, build) => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const service = build() as unknown as {
      pool: { emit: (event: string, error: Error) => boolean };
    };

    // Without a listener, EventEmitter throws on 'error' (what crashed CI)
    expect(() =>
      service.pool.emit(
        'error',
        new Error('terminating connection due to administrator command'),
      ),
    ).not.toThrow();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('administrator command'),
    );
    warn.mockRestore();
  });
});
