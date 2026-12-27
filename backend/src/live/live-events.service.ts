import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import type { ActivityDto } from '../activities/dto/activity.dto';
import type { WhatsappConnectionDto } from '../whatsapp/dto/whatsapp.dto';

export type LiveEvent =
  // The message itself travels with the event, so the page shows it without asking for it
  | { type: 'message'; leadId: string; activity: ActivityDto }
  // The lead has a new reading or a new score
  | { type: 'lead'; leadId: string }
  | { type: 'whatsapp'; connection: WhatsappConnectionDto }
  | { type: 'whatsapp-senders' };

/**
 * Sends events to the open pages of a user. They live in the memory of this process: with several
 * servers, send them through PostgreSQL LISTEN/NOTIFY or Redis instead.
 */
@Injectable()
export class LiveEventsService implements OnModuleDestroy {
  /** The server is stopping: open pages would hold it back. */
  readonly stopping = new Subject<void>();
  private readonly pages = new Map<string, Set<Subject<LiveEvent>>>();

  /** The caller decides who may see the event. */
  publish(
    userIds: Iterable<string | null | undefined>,
    event: LiveEvent,
  ): void {
    for (const userId of new Set(userIds)) {
      if (userId) {
        this.pages.get(userId)?.forEach((page) => page.next(event));
      }
    }
  }

  forUser(userId: string): Observable<LiveEvent> {
    return new Observable((subscriber) => {
      const page = new Subject<LiveEvent>();
      const subscription = page.subscribe(subscriber);
      const pages = this.pages.get(userId) ?? new Set();
      this.pages.set(userId, pages.add(page));
      return () => {
        subscription.unsubscribe();
        pages.delete(page);
        if (pages.size === 0) {
          this.pages.delete(userId);
        }
      };
    });
  }

  onModuleDestroy(): void {
    this.stopping.next();
  }
}
