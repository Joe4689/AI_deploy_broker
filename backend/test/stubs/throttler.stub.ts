/**
 * Throttler Stub for Jest Unit and E2E Tests
 *
 * WHY THIS STUB EXISTS:
 * @nestjs/throttler (v6.7.1) is distributed as CommonJS and internally uses
 * require() to import @nestjs/common. NestJS 12 packages are pure ES Modules ("type": "module").
 * While this CommonJS-requiring-ESM structure works properly at runtime under Node 22,
 * it cannot be loaded inside Jest's synthetic VM loader (--experimental-vm-modules)
 * due to Jest's require(esm) limitation.
 *
 * To avoid running synthetic rate-limiting shims in tests, this stub is strictly a no-op
 * placeholder for Jest test execution. Real rate-limiting behavior, @Throttle options,
 * and 429 responses from the actual @nestjs/throttler library are verified against the real
 * compiled Node.js application process in test/http-security.int-spec.ts.
 */

import {
  CanActivate,
  DynamicModule,
  Global,
  HttpException,
  HttpStatus,
  Injectable,
  Module,
} from '@nestjs/common';

export const Throttle =
  (_options?: unknown): MethodDecorator & ClassDecorator =>
  () => {};

export const SkipThrottle =
  (_skip?: unknown): MethodDecorator & ClassDecorator =>
  () => {};

export class ThrottlerException extends HttpException {
  constructor(message = 'ThrottlerException: Too Many Requests') {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

export function seconds(s: number): number {
  return s * 1000;
}

export function minutes(m: number): number {
  return m * 60 * 1000;
}

export function hours(h: number): number {
  return h * 3600 * 1000;
}

@Injectable()
export class ThrottlerGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

@Global()
@Module({
  providers: [ThrottlerGuard],
  exports: [ThrottlerGuard],
})
export class ThrottlerModule {
  static forRoot(_options?: unknown): DynamicModule {
    return {
      module: ThrottlerModule,
      providers: [ThrottlerGuard],
      exports: [ThrottlerGuard],
    };
  }

  static forRootAsync(_options?: unknown): DynamicModule {
    return {
      module: ThrottlerModule,
      providers: [ThrottlerGuard],
      exports: [ThrottlerGuard],
    };
  }
}
