import { ms } from '../../logic/dates';
import type { ConversationSummary, Lead, Message, Template } from '../../types';
import { toSummary, type AiSuggestionField, type AiSuggestionItem, type OutgoingMessage } from '../messages';
import { mapLead, mapMessage, type BackendActivityDto, type BackendAiSuggestionDto, type BackendLeadDto } from './mappers';
import { liveHttp } from './session';

interface TimelineResponseDto {
  items: BackendActivityDto[];
  nextCursor: string | null;
}

const byTimeAsc = (a: Message, b: Message) => ms(a.sentAt) - ms(b.sentAt);

function matchAnalysis(activity: BackendActivityDto, analyses: BackendAiSuggestionDto[]): BackendAiSuggestionDto | null {
  const byId = analyses.find((a) => a.activityId && a.activityId === activity.id);
  if (byId) return byId;
  if (!activity.content) return null;
  return analyses.find((a) => !a.activityId && a.messageExcerpt && activity.content?.startsWith(a.messageExcerpt)) ?? null;
}

/** The last message of each open lead that has a chat, newest first. */
async function conversations(search?: string): Promise<ConversationSummary[]> {
  const rows = await liveHttp.get<{ leadId: string; last: BackendActivityDto }[]>('/conversations', { search });
  return rows.map(({ leadId, last }) => toSummary(mapMessage(last, leadId)));
}

export const messages = {
  inbox: (): Promise<ConversationSummary[]> => conversations(),

  /** The conversations of clients whose name, phone or messages match, older messages included. */
  search: (text: string): Promise<ConversationSummary[]> => conversations(text.trim()),

  /** The sound of a voice note. */
  voice: async (leadId: string, messageId: string): Promise<Blob> => (await liveHttp.open('GET', `/leads/${leadId}/voice-notes/${messageId}`)).blob(),

  list: async (leadId: string): Promise<Message[]> => {
    const [timeline, analyses] = await Promise.all([
      liveHttp.get<TimelineResponseDto>(`/leads/${leadId}/timeline`, { type: 'WHATSAPP', limit: 50 }),
      liveHttp.get<BackendAiSuggestionDto[]>(`/leads/${leadId}/ai-suggestions?includeResolved=true`).catch(() => [] as BackendAiSuggestionDto[]),
    ]);
    // Newest first from the server. WhatsApp times have no milliseconds, so the order inside a second counts
    return timeline.items.map((a) => mapMessage(a, leadId, matchAnalysis(a, analyses))).reverse().sort(byTimeAsc);
  },

  markRead: async (): Promise<void> => Promise.resolve(),

  send: async (leadId: string, outgoing: OutgoingMessage): Promise<Message> => {
    const activity = await liveHttp.post<BackendActivityDto>(`/leads/${leadId}/activities`, {
      type: 'WHATSAPP',
      direction: 'OUTBOUND',
      content: outgoing.body,
    });
    return mapMessage(activity, leadId);
  },

  logInbound: async (leadId: string, body: string): Promise<Message> => {
    const activity = await liveHttp.post<BackendActivityDto>(`/leads/${leadId}/activities`, {
      type: 'WHATSAPP',
      direction: 'INBOUND',
      content: body,
    });
    return mapMessage(activity, leadId);
  },

  aiSuggestions: async (leadId: string): Promise<AiSuggestionItem[]> => {
    return liveHttp.get<BackendAiSuggestionDto[]>(`/leads/${leadId}/ai-suggestions`);
  },

  applyAiSuggestion: async (leadId: string, analysisId: string, fields: AiSuggestionField[]): Promise<Lead> => {
    const updated = await liveHttp.post<BackendLeadDto>(`/leads/${leadId}/ai-suggestions/${analysisId}/apply`, { fields });
    return mapLead(updated);
  },

  dismissAiSuggestion: async (leadId: string, analysisId: string): Promise<void> => {
    await liveHttp.post(`/leads/${leadId}/ai-suggestions/${analysisId}/dismiss`, {});
  },

  retry: async (): Promise<Message> => {
    throw new Error('Retry is not supported in live mode');
  },

  revertProfileUpdate: async (messageId: string): Promise<Message> => {
    await liveHttp.post('/ai-feedback', { target: 'PROFILE_UPDATE', activityId: messageId, action: 'undo' });
    return {
      id: messageId,
      leadId: '',
      direction: 'in',
      kind: 'system',
      body: '',
      sentAt: new Date().toISOString(),
      status: 'sent',
      read: true,
    };
  },

  templates: async (): Promise<Template[]> => Promise.resolve([]),
};
