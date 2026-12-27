import type { WhatsAppSender, WhatsAppStatus } from '../../types';
import { listen } from './events';
import { mapWhatsApp, type BackendWhatsAppConnectionDto } from './mappers';
import { liveHttp } from './session';

const PATH = '/whatsapp/connection';

export const whatsapp = {
  status: async (): Promise<WhatsAppStatus> => mapWhatsApp(await liveHttp.get<BackendWhatsAppConnectionDto>(PATH)),
  connect: async (): Promise<WhatsAppStatus> => mapWhatsApp(await liveHttp.post<BackendWhatsAppConnectionDto>(PATH)),
  disconnect: async (): Promise<WhatsAppStatus> => mapWhatsApp(await liveHttp.del<BackendWhatsAppConnectionDto>(PATH)),
  senders: (): Promise<WhatsAppSender[]> => liveHttp.get<WhatsAppSender[]>('/whatsapp/senders'),
  linkSender: (id: string, leadId: string): Promise<void> => liveHttp.post(`/whatsapp/senders/${id}/link`, { leadId }),
  ignoreSender: (id: string): Promise<void> => liveHttp.post(`/whatsapp/senders/${id}/ignore`),
  listen,
};
