import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validateM1Result } from './m1-result.validator';
import {
  M1AnalysisResult,
  M1AnalyzeRequest,
  M1RejectedError,
  M1TransportError,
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

  async analyze(
    req: M1AnalyzeRequest,
    requestId: string,
  ): Promise<M1AnalysisResult> {
    if (!this.baseUrl) {
      throw new M1TransportError('transport', 'M1_URL is not configured');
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
      const message = error instanceof Error ? error.message : String(error);
      throw new M1TransportError('transport', `M1 request failed: ${message}`);
    }

    if (!response.ok) {
      // Free the connection: the error body is not used
      await response.body?.cancel().catch(() => undefined);
    }

    // 408 / 429 are temporary like 5xx: retry later instead of failing for good
    if (
      response.status >= 500 ||
      response.status === 408 ||
      response.status === 429
    ) {
      throw new M1TransportError(
        'http_5xx',
        `M1 returned HTTP ${response.status}`,
      );
    }

    if (!response.ok) {
      throw new M1RejectedError(
        'http_4xx',
        `M1 rejected request with HTTP ${response.status}`,
      );
    }

    // Reading the body can still time out or drop: that is a transport failure (retryable)
    let raw: string;
    try {
      raw = await response.text();
    } catch (error: unknown) {
      throw new M1TransportError(
        isTimeoutError(error) ? 'timeout' : 'transport',
        'M1 response body could not be read',
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new M1RejectedError('invalid_response', 'M1 returned invalid JSON');
    }

    return validateM1Result(parsed);
  }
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
