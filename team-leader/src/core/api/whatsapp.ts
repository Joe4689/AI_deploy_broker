import { read, write } from '../mocks/flags';
import * as seed from '../mocks/seed';
import type { LiveListeners, WhatsAppSender, WhatsAppStatus } from '../types';
import { copy } from './shared';

const connected = (): WhatsAppStatus => ({ ...seed.whatsapp, templates: copy(seed.templates) });

export const whatsapp = {
  status: (): Promise<WhatsAppStatus> => read(connected),
  connect: (): Promise<WhatsAppStatus> => write(connected),
  disconnect: (): Promise<WhatsAppStatus> => write(() => ({ state: 'off', phone: '', templates: [] })),
  senders: (): Promise<WhatsAppSender[]> => read(() => []),
  linkSender: ((): Promise<void> => write(() => undefined)) as (id: string, leadId: string) => Promise<void>,
  ignoreSender: ((): Promise<void> => write(() => undefined)) as (id: string) => Promise<void>,
  /** Listens until the returned function is called. Nothing arrives by itself in the mock. */
  listen: ((): (() => void) => () => undefined) as (listeners: LiveListeners) => () => void,
};
