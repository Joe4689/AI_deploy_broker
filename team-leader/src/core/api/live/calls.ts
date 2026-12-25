import type { CallLog, CallLogInput } from '../../types';
import {
  mapCallLog,
  mapStageToStatus,
  toBackendCallOutcome,
  type BackendActivityDto,
} from './mappers';
import { liveHttp } from './session';

interface TimelineResponseDto {
  items: BackendActivityDto[];
  nextCursor: string | null;
}

export const calls = {
  list: async (leadId: string): Promise<CallLog[]> => {
    const timeline = await liveHttp.get<TimelineResponseDto>(`/leads/${leadId}/timeline`, { type: 'CALL', limit: 50 });
    return timeline.items.map((a) => mapCallLog(a, leadId));
  },

  log: async (input: CallLogInput): Promise<CallLog> => {
    const occurredAt = new Date(input.startedAt).toISOString();
    const activity = await liveHttp.post<BackendActivityDto>(`/leads/${input.leadId}/activities`, {
      type: 'CALL',
      direction: input.direction === 'incoming' ? 'INBOUND' : 'OUTBOUND',
      callOutcome: toBackendCallOutcome(input.outcome),
      durationSeconds: input.durationSec,
      ...(input.notes.trim() ? { content: input.notes.trim() } : {}),
      occurredAt,
    });

    if (input.nextFollowUp) {
      await liveHttp.post(`/leads/${input.leadId}/follow-ups`, {
        type: input.nextFollowUp.kind === 'visit' ? 'MEETING' : 'CALL',
        dueAt: new Date(input.nextFollowUp.at).toISOString(),
        ...(input.notes.trim() ? { note: input.notes.trim().slice(0, 1000) } : {}),
      });
    }

    if (input.stageTo) {
      await liveHttp.patch(`/leads/${input.leadId}/status`, {
        status: mapStageToStatus(input.stageTo),
      });
    }

    return mapCallLog(activity, input.leadId);
  },
};
