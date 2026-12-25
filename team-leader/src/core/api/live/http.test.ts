import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../shared';
import { ApiError, createHttpClient } from './http';
import { createSession } from './session';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('live http client & session refresh-and-retry', () => {
  it('refreshes once on 401 and retries the original request successfully', async () => {
    let accessToken: string | null = 'expired-token';
    const onSessionExpired = vi.fn();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { statusCode: 401, message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, items: [1, 2] }));

    const onUnauthorized = vi.fn(async () => {
      accessToken = 'fresh-token';
      return true;
    });

    const http = createHttpClient({
      baseUrl: '/api/v1',
      fetchImpl,
      getAccessToken: () => accessToken,
      onUnauthorized,
      onSessionExpired,
    });

    const result = await http.get<{ ok: boolean; items: number[] }>('/leads/my');
    expect(result).toEqual({ ok: true, items: [1, 2] });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const secondHeaders = fetchImpl.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondHeaders['Authorization']).toBe('Bearer fresh-token');
  });

  it('clears the session when retry also returns 401', async () => {
    const storageMap = new Map<string, string>();
    const storage = {
      get: (k: string) => storageMap.get(k) ?? null,
      set: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      remove: (k: string) => {
        storageMap.delete(k);
      },
    };

    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        return jsonResponse(200, {
          accessToken: 'initial-access',
          refreshToken: 'initial-refresh',
          expiresIn: 900,
          user: { id: 'u1', email: 'a@b.com', fullName: 'Tarek', phone: null, role: 'TEAM_LEADER', seniority: 'SENIOR', teamId: 't1', brokerageId: 'b1' },
        });
      }
      if (url.endsWith('/auth/me')) {
        return jsonResponse(200, { id: 'u1', email: 'a@b.com', fullName: 'Tarek', phone: null, role: 'TEAM_LEADER', seniority: 'SENIOR', teamId: 't1', brokerageId: 'b1' });
      }
      if (url.endsWith('/me/profile')) {
        return jsonResponse(200, { id: 'u1', email: 'a@b.com', fullName: 'Tarek', phone: null, role: 'TEAM_LEADER', seniority: 'SENIOR', teamId: 't1', brokerageId: 'b1', team: { id: 't1', name: 'Delta' } });
      }
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, { accessToken: 'rotated-access', refreshToken: 'rotated-refresh', expiresIn: 900 });
      }
      // Protected resource returns 401 twice
      return jsonResponse(401, { statusCode: 401, message: 'Unauthorized' });
    });

    const session = createSession({ fetchImpl });
    session.configureStorage(storage);
    await session.login('a@b.com', 'secret');
    expect(session.isAuthenticated()).toBe(true);
    expect(storageMap.get('brokeriq.refreshToken')).toBe('initial-refresh');

    const listener = vi.fn();
    session.subscribe(listener);

    await expect(session.http.get('/leads/my')).rejects.toBeInstanceOf(ApiError);
    expect(session.isAuthenticated()).toBe(false);
    expect(session.getAccessToken()).toBeNull();
    expect(session.getUser()).toBeNull();
    expect(storageMap.get('brokeriq.refreshToken')).toBeUndefined();
    expect(listener).toHaveBeenCalled();
  });

  it('maps 404 to NotFoundError and carries status + code on ApiError', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(404, { statusCode: 404, message: 'Lead not found' }))
      .mockResolvedValueOnce(jsonResponse(409, { statusCode: 409, code: 'DUPLICATE_PHONE', message: 'Phone already exists' }));

    const http = createHttpClient({
      baseUrl: '/api/v1',
      fetchImpl,
      getAccessToken: () => 'tok',
      onUnauthorized: async () => false,
      onSessionExpired: () => undefined,
    });

    await expect(http.get('/leads/missing')).rejects.toBeInstanceOf(NotFoundError);
    try {
      await http.post('/leads', { fullName: 'Test', phone: '+201001234567' });
      expect.unreachable('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(409);
      expect((err as ApiError).code).toBe('DUPLICATE_PHONE');
    }
  });
});
