import { now } from '../../logic/clock';
import { addMinutes, ms, toIso } from '../../logic/dates';
import { rankQueue } from '../../logic/leads';
import { normalizeEgyptPhone } from '../../logic/phone';
import type { Lead, LeadStage, NoteTagRef, Notification, SlotKey, SlotValue } from '../../types';
import type { NewLeadInput } from '../leads';
import { DuplicatePhoneError } from '../shared';
import { ApiError } from './http';
import {
  areaKeyToString,
  mapLead,
  mapNote,
  mapNotification,
  mapStageToStatus,
  toLocalized,
  toPropertyType,
  type BackendActivityDto,
  type BackendLeadDto,
  type BackendNotificationDto,
} from './mappers';
import { liveHttp } from './session';

interface LeadListResponseDto {
  items: BackendLeadDto[];
  page: number;
  limit: number;
  total: number;
}

interface TimelineResponseDto {
  items: BackendActivityDto[];
  nextCursor: string | null;
}

interface NotificationsListResponseDto {
  items: BackendNotificationDto[];
  nextCursor: string | null;
}

/** Today Done/Skip/Snooze are kept in session memory and reported to /ai-feedback. */
const resolvedToday = new Set<string>();
const snoozedToday = new Map<string, string>();

export function resetSessionQueueState(): void {
  resolvedToday.clear();
  snoozedToday.clear();
}

function applyQueueState(lead: Lead): Lead {
  const snoozedUntil = snoozedToday.get(lead.id) ?? null;
  const activeSnooze = snoozedUntil && ms(snoozedUntil) > now().getTime() ? snoozedUntil : null;
  return {
    ...lead,
    needsYouToday: lead.needsYouToday && !resolvedToday.has(lead.id),
    snoozedUntil: activeSnooze,
  };
}

async function fetchAllMyLeads(): Promise<BackendLeadDto[]> {
  const first = await liveHttp.get<LeadListResponseDto>('/leads/my', { page: 1, limit: 50 });
  const items = [...first.items];
  const totalPages = Math.min(5, Math.ceil(first.total / first.limit));
  if (totalPages > 1) {
    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => liveHttp.get<LeadListResponseDto>('/leads/my', { page: i + 2, limit: 50 })),
    );
    for (const page of rest) items.push(...page.items);
  }
  return items;
}

export const leads = {
  list: async (): Promise<Lead[]> => {
    const items = await fetchAllMyLeads();
    return items.map((d) => applyQueueState(mapLead(d))).filter((l) => l.outcome === 'open');
  },

  get: async (id: string): Promise<Lead> => {
    const [detail, timeline] = await Promise.all([
      liveHttp.get<BackendLeadDto>(`/leads/${id}`),
      liveHttp.get<TimelineResponseDto>(`/leads/${id}/timeline`, { type: 'NOTE', limit: 50 }).catch(() => ({ items: [], nextCursor: null })),
    ]);
    return applyQueueState(mapLead(detail, timeline.items.map(mapNote)));
  },

  queue: async (): Promise<Lead[]> => {
    const open = await leads.list();
    return rankQueue(open, now(), true);
  },

  snooze: async (id: string, minutes: number): Promise<Lead> => {
    const until = toIso(addMinutes(now(), minutes));
    snoozedToday.set(id, until);
    await liveHttp.post('/ai-feedback', { target: 'SUGGESTION', leadId: id, action: 'snooze', reason: `${minutes}m` }).catch(() => undefined);
    return leads.get(id);
  },

  resolve: async (id: string, action: 'done' | 'skip', reason?: string): Promise<Lead> => {
    resolvedToday.add(id);
    await liveHttp.post('/ai-feedback', { target: 'SUGGESTION', leadId: id, action, ...(reason ? { reason } : {}) }).catch(() => undefined);
    return leads.get(id);
  },

  restore: async (id: string): Promise<Lead> => {
    resolvedToday.delete(id);
    snoozedToday.delete(id);
    return leads.get(id);
  },

  create: async (input: NewLeadInput): Promise<Lead> => {
    const phone = normalizeEgyptPhone(input.phone);
    if (!phone) throw new ApiError(400, 'Invalid Egyptian phone number');
    try {
      const created = await liveHttp.post<BackendLeadDto>('/leads', {
        fullName: input.name.trim(),
        phone,
      });
      return applyQueueState(mapLead(created));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === 'DUPLICATE_PHONE') {
        const search = await liveHttp.get<LeadListResponseDto>('/leads/my', { search: phone, limit: 1 }).catch(() => null);
        const found = search?.items[0];
        if (found) throw new DuplicatePhoneError(mapLead(found));
        const placeholder = mapLead({
          id: 'duplicate',
          fullName: phone,
          phone,
          status: 'NEW',
          priority: 'MEDIUM',
          score: null,
          propertyType: null,
          budgetMin: null,
          budgetMax: null,
          preferredAreas: [],
          nextFollowUpAt: null,
          lastContactedAt: null,
          assignedAt: null,
          createdAt: new Date().toISOString(),
          campaign: null,
        });
        placeholder.name = toLocalized(phone);
        throw new DuplicatePhoneError(placeholder);
      }
      throw error;
    }
  },

  setStage: async (id: string, stage: LeadStage): Promise<Lead> => {
    const updated = await liveHttp.patch<BackendLeadDto>(`/leads/${id}/status`, {
      status: mapStageToStatus(stage),
    });
    return applyQueueState(mapLead(updated));
  },

  updateSlot: async (id: string, key: SlotKey, value: SlotValue | null): Promise<Lead> => {
    const patch: Record<string, unknown> = {};
    if (value?.kind === 'budget') {
      patch.budgetMin = value.min;
      patch.budgetMax = value.max;
    } else if (value?.kind === 'area') {
      patch.preferredAreas = [areaKeyToString(value.area)];
    } else if (key === 'area' && value === null) {
      patch.preferredAreas = [];
    } else if (value?.kind === 'unit') {
      patch.propertyType = toPropertyType(value.unitType);
    }

    if (Object.keys(patch).length > 0) {
      await liveHttp.patch<BackendLeadDto>(`/leads/${id}`, patch);
    }
    await liveHttp.post('/ai-feedback', { target: 'SLOT', leadId: id, slot: key, value, previous: null }).catch(() => undefined);
    return leads.get(id);
  },

  addNote: async (id: string, text: string, tag?: NoteTagRef): Promise<Lead> => {
    await liveHttp.post(`/leads/${id}/activities`, { type: 'NOTE', ...(text ? { content: text } : {}), ...tag });
    return leads.get(id);
  },

  undoNote: async (id: string, noteId: string): Promise<Lead> => {
    await liveHttp.post(`/leads/${id}/activities/${noteId}/undo`, {});
    return leads.get(id);
  },

  notifications: async (): Promise<Notification[]> => {
    const res = await liveHttp.get<NotificationsListResponseDto>('/notifications/my', { limit: 30 });
    return res.items.map(mapNotification);
  },

  markNotificationsRead: async (): Promise<void> => {
    await liveHttp.post('/notifications/read-all', {});
  },
};
