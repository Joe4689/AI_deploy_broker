import { ms } from '../../logic/dates';
import type { ConversationSummary, Lead, Message, Template } from '../../types';
import type { AiSuggestionField, AiSuggestionItem, OutgoingMessage } from '../messages';
import { leads } from './leads';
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

const CONVERSATIONS = 30;

/** The last message of each lead that has a chat, newest first. */
async function summarize(leadIds: string[]): Promise<ConversationSummary[]> {
  const results = await Promise.all(
    leadIds.map(async (leadId): Promise<ConversationSummary | null> => {
      const tl = await liveHttp.get<TimelineResponseDto>(`/leads/${leadId}/timeline`, { type: 'WHATSAPP', limit: 1 }).catch(() => ({ items: [], nextCursor: null }));
      const latest = tl.items[0];
      if (!latest) return null;
      return {
        leadId,
        last: mapMessage(latest, leadId),
        unread: 0,
        transcribing: false,
      };
    }),
  );
  return results.filter((r): r is ConversationSummary => r !== null).sort((a, b) => ms(b.last.sentAt) - ms(a.last.sentAt));
}

export const messages = {
  inbox: async (): Promise<ConversationSummary[]> => summarize((await leads.list()).slice(0, CONVERSATIONS).map(({ id }) => id)),

  /** The conversations of clients whose name, phone or messages match, older messages included. */
  search: async (text: string): Promise<ConversationSummary[]> => {
    const found = await liveHttp.get<{ items: BackendLeadDto[] }>('/leads/my', { search: text.trim(), searchMessages: true, limit: CONVERSATIONS });
    return summarize(found.items.map(({ id }) => id));
  },

  list: async (leadId: string): Promise<Message[]> => {
    const [timeline, analyses] = await Promise.all([
      liveHttp.get<TimelineResponseDto>(`/leads/${leadId}/timeline`, { type: 'WHATSAPP', limit: 50 }),
      liveHttp.get<BackendAiSuggestionDto[]>(`/leads/${leadId}/ai-suggestions?includeResolved=true`).catch(() => [] as BackendAiSuggestionDto[]),
    ]);
    return timeline.items.map((a) => mapMessage(a, leadId, matchAnalysis(a, analyses))).sort(byTimeAsc);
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
