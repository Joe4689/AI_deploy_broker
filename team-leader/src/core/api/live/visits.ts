import { ms } from '../../logic/dates';
import type { Visit, VisitInput } from '../../types';
import { mapSiteVisit, type BackendPropertyDto, type BackendSiteVisitDto } from './mappers';
import { liveHttp } from './session';

interface SiteVisitAgendaResponseDto {
  items: BackendSiteVisitDto[];
  page: number;
  limit: number;
  total: number;
}

export const visits = {
  list: async (from: string, to: string): Promise<Visit[]> => {
    const res = await liveHttp.get<SiteVisitAgendaResponseDto>('/site-visits/my', { range: 'all', limit: 50 });
    const startMs = ms(from);
    const endMs = ms(to);
    return res.items
      .filter((v) => v.status !== 'CANCELLED' && v.status !== 'NO_SHOW')
      .map(mapSiteVisit)
      .filter((v) => ms(v.startsAt) >= startMs && ms(v.startsAt) < endMs)
      .sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
  },

  forLead: async (leadId: string): Promise<Visit[]> => {
    const items = await liveHttp.get<BackendSiteVisitDto[]>(`/leads/${leadId}/site-visits`);
    return items.filter((v) => v.status !== 'CANCELLED' && v.status !== 'NO_SHOW').map(mapSiteVisit);
  },

  book: async (input: VisitInput): Promise<Visit> => {
    let projectId = input.unitId;
    let propertyId: string | undefined;
    try {
      const prop = await liveHttp.get<BackendPropertyDto>(`/properties/${input.unitId}`);
      projectId = prop.project.id;
      propertyId = prop.id;
    } catch {
      propertyId = undefined;
    }

    const scheduledAt = new Date(input.startsAt).toISOString();
    const visit = await liveHttp.post<BackendSiteVisitDto>(`/leads/${input.leadId}/site-visits`, {
      projectId,
      ...(propertyId ? { propertyId } : {}),
      scheduledAt,
      meetingPoint: input.meetingPoint === 'pick_up' ? 'Pick up' : 'Sales office',
    });

    if (input.addToAgenda) {
      await liveHttp
        .post(`/leads/${input.leadId}/follow-ups`, {
          type: 'MEETING',
          dueAt: scheduledAt,
          note: 'Site visit reminder',
        })
        .catch(() => undefined);
    }

    if (input.sendConfirmation && input.confirmationBody.trim()) {
      await liveHttp.post(`/leads/${input.leadId}/activities`, {
        type: 'WHATSAPP',
        direction: 'OUTBOUND',
        content: input.confirmationBody.trim(),
      });
    }

    return mapSiteVisit(visit);
  },
};
