import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readPaidCalls, validateM1Result } from './m1-result.validator';
import {
  M1AnalysisResult,
  M1AnalyzeRequest,
  M1PaidCall,
  M1RejectedError,
  M1TransportError,
  M1UnavailableError,
} from './m1.types';

@Injectable()
export class M1Client {
  private readonly logger = new Logger(M1Client.name);
  private readonly baseUrl?: string;
  private readonly apiToken?: string;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService) {
    const rawUrl = configService.get<string>('M1_URL');
    this.baseUrl = rawUrl ? rawUrl.replace(/\/+$/, '') : undefined;

    this.apiToken = configService.get<string>('M1_API_TOKEN') || undefined;

    this.timeoutMs = configService.get<number>('M1_TIMEOUT_MS', 5000);

    if (this.baseUrl) {
      this.logger.log(`M1 client configured (timeoutMs=${this.timeoutMs})`);
    } else {
      this.logger.log('M1 client not configured (M1_URL unset)');
    }
  }

  isConfigured(): boolean {
    return this.baseUrl !== undefined;
  }

  /** Paid calls are reported before the answer is judged, since a failed one costs money too. */
  async analyze(
    req: M1AnalyzeRequest,
    requestId: string,
    onPaidCalls: (calls: M1PaidCall[]) => Promise<void>,
  ): Promise<M1AnalysisResult> {
    if (!this.baseUrl) {
      throw new M1UnavailableError('m1_not_configured');
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-request-id': requestId,
    };
    if (this.apiToken) {
      headers['X-Internal-Token'] = this.apiToken;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify(req),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error: unknown) {
      if (isTimeoutError(error)) {
        throw new M1TransportError('timeout', 'M1 request timed out');
      }
      throw new M1UnavailableError('m1_unreachable');
    }

    // Reading the body can still time out or drop
    let raw: string;
    try {
      raw = await response.text();
    } catch (error: unknown) {
      if (!response.ok) {
        throw toM1Error(response.status, undefined);
      }
      if (isTimeoutError(error)) {
        throw new M1TransportError('timeout', 'M1 response timed out');
      }
      throw new M1UnavailableError('m1_unreachable');
    }

    const parsed = parseJson(raw);
    const paidCalls = readPaidCalls(parsed);
    if (paidCalls.length > 0) {
      await onPaidCalls(paidCalls);
    }

    if (!response.ok) {
      throw toM1Error(response.status, parsed);
    }
    if (parsed === undefined) {
      throw new M1RejectedError('invalid_response', 'M1 returned invalid JSON');
    }

    return validateM1Result(parsed);
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The error codes of ml/m1-fastapi/CONTEXT.md. */
function toM1Error(status: number, body: unknown): Error {
  if (status === 503 || status === 429) {
    const detail = (body as { detail?: unknown } | null | undefined)?.detail;
    return new M1UnavailableError(
      typeof detail === 'string' && /^provider_[a-z_]{1,40}$/.test(detail)
        ? detail
        : 'm1_busy',
    );
  }
  if (status === 401 || status === 403) {
    return new M1UnavailableError('m1_token_rejected');
  }
  if (status === 408 || status === 504) {
    return new M1TransportError('timeout', `M1 returned HTTP ${status}`);
  }
  if (status >= 500) {
    return new M1TransportError('http_5xx', `M1 returned HTTP ${status}`);
  }
  return new M1RejectedError(
    'http_4xx',
    `M1 rejected request with HTTP ${status}`,
  );
}

function getErrorName(value: unknown): string | undefined {
  if (typeof value === 'object' && value !== null && 'name' in value) {
    const name = (value as { name: unknown }).name;
    return typeof name === 'string' ? name : undefined;
  }
  return undefined;
}

function isTimeoutError(error: unknown): boolean {
  const name = getErrorName(error);
  if (name === 'TimeoutError' || name === 'AbortError') {
    return true;
  }
  if (typeof error === 'object' && error !== null && 'cause' in error) {
    const causeName = getErrorName((error as { cause: unknown }).cause);
    return causeName === 'TimeoutError' || causeName === 'AbortError';
  }
  return false;
}
