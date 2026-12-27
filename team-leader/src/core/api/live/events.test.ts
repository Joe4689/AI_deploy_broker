import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveListeners } from '../../types';
import { listen } from './events';
import { ApiError } from './http';

/** A response that stays open until the test ends it. */
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const encoder = new TextEncoder();
  return {
    response: new Response(body),
    send: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

const activity = {
  id: 'a1',
  type: 'WHATSAPP',
  direction: 'INBOUND',
  callOutcome: null,
  durationSeconds: null,
  content: 'عايز شقة',
  fromStatus: null,
  toStatus: null,
  occurredAt: '2026-12-27T10:00:00.000Z',
  createdAt: '2026-12-27T10:00:00.000Z',
  user: { id: 'u1', fullName: 'Broker' },
};

const listeners = () => ({ onMessage: vi.fn(), onLead: vi.fn(), onWhatsApp: vi.fn(), onSenders: vi.fn(), onOpen: vi.fn() }) satisfies LiveListeners;

let stop: () => void = () => undefined;
beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('listen', () => {
  it('tells about each event, also one that arrives in pieces', async () => {
    const page = stream();
    const heard = listeners();
    stop = listen(heard, { open: () => Promise.resolve(page.response) });
    await vi.waitFor(() => expect(heard.onOpen).toHaveBeenCalledTimes(1));

    const event = `event: message\nid: 1\ndata: ${JSON.stringify({ type: 'message', leadId: 'l1', activity })}\n\n`;
    page.send('data: {"type":"ping"}\n\n' + event.slice(0, 60));
    page.send(event.slice(60) + 'data: {"type":"lead","leadId":"l1"}\n\ndata: {"type":"whatsapp-senders"}\n\n');
    page.send('data: {"type":"whatsapp","connection":{"status":"SCAN_QR","qr":"abc"}}\n\n');
    await vi.waitFor(() => expect(heard.onWhatsApp).toHaveBeenCalledWith({ state: 'scan_qr', phone: '', qr: 'abc', templates: [] }));
    expect(heard.onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', leadId: 'l1', direction: 'in', body: 'عايز شقة' }));
    expect(heard.onLead).toHaveBeenCalledWith('l1');
    expect(heard.onSenders).toHaveBeenCalledTimes(1);
  });

  it('connects again after the end, an error and a silent connection', async () => {
    const [first, second, third] = [stream(), stream(), stream()];
    const open = vi
      .fn()
      .mockResolvedValueOnce(first.response)
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(second.response)
      .mockResolvedValueOnce(third.response);
    const heard = listeners();
    stop = listen(heard, { open });
    await vi.waitFor(() => expect(heard.onOpen).toHaveBeenCalledTimes(1));
    first.end();
    await vi.advanceTimersByTimeAsync(4_000);
    await vi.waitFor(() => expect(heard.onOpen).toHaveBeenCalledTimes(2));

    const { signal } = open.mock.calls[2]?.[2] as { signal: AbortSignal };
    await vi.advanceTimersByTimeAsync(46_000);
    expect(signal.aborted).toBe(true);
  });

  it('stops when the session has ended, and when the page closes', async () => {
    const signedOut = vi.fn().mockRejectedValue(new ApiError(401, 'Unauthorized'));
    listen(listeners(), { open: signedOut });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(signedOut).toHaveBeenCalledTimes(1);

    const page = stream();
    const open = vi.fn().mockResolvedValue(page.response);
    const heard = listeners();
    listen(heard, { open })();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(open).toHaveBeenCalledTimes(1);
    expect(heard.onOpen).not.toHaveBeenCalled();
  });
});
