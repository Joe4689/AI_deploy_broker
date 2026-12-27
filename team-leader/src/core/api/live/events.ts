import type { LiveListeners } from '../../types';
import { ApiError, type HttpClient } from './http';
import { mapMessage, mapWhatsApp, type BackendActivityDto, type BackendWhatsAppConnectionDto } from './mappers';
import { liveHttp } from './session';

type LiveEventDto =
  | { type: 'ping' }
  | { type: 'message'; leadId: string; activity: BackendActivityDto }
  | { type: 'lead'; leadId: string }
  | { type: 'whatsapp'; connection: BackendWhatsAppConnectionDto }
  | { type: 'whatsapp-senders' };

/** The server pings every 20 seconds, so after this the connection is dead. */
const SILENT_MS = 45_000;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 30_000;

function tell(listeners: LiveListeners, event: LiveEventDto): void {
  switch (event.type) {
    case 'message':
      return listeners.onMessage(mapMessage(event.activity, event.leadId));
    case 'lead':
      return listeners.onLead(event.leadId);
    case 'whatsapp':
      return listeners.onWhatsApp(mapWhatsApp(event.connection));
    case 'whatsapp-senders':
      return listeners.onSenders();
  }
}

/**
 * Hears new messages and scores the moment the server has them, and connects again when the connection is
 * lost. The browser's own EventSource cannot send the access token, so this reads the stream itself.
 */
export function listen(listeners: LiveListeners, http: Pick<HttpClient, 'open'> = liveHttp): () => void {
  let stopped = false;
  let abort = new AbortController();
  let wait = FIRST_WAIT_MS;
  let wake: () => void = () => undefined;

  const readOnce = async () => {
    abort = new AbortController();
    const connection = abort;
    let silence = setTimeout(() => connection.abort(), SILENT_MS);
    try {
      const response = await http.open('GET', '/live-events', { signal: connection.signal });
      const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader || stopped) return;
      wait = FIRST_WAIT_MS;
      listeners.onOpen();
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stopped) return;
        clearTimeout(silence);
        silence = setTimeout(() => connection.abort(), SILENT_MS);
        const parts = (rest + value).split('\n\n');
        rest = parts.pop() ?? '';
        for (const part of parts) {
          const data = /^data: (.*)$/m.exec(part)?.[1];
          if (data) tell(listeners, JSON.parse(data) as LiveEventDto);
        }
      }
    } finally {
      clearTimeout(silence);
      connection.abort();
    }
  };

  const run = async () => {
    while (!stopped) {
      try {
        await readOnce();
      } catch (error) {
        // Signed out: listening starts again with the next sign-in
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return;
      }
      if (stopped) return;
      const delay = wait;
      wait = Math.min(wait * 2, MAX_WAIT_MS);
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, delay);
      });
    }
  };
  void run();

  return () => {
    stopped = true;
    abort.abort();
    wake();
  };
}
