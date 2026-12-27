import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ActivityDirection, ActivityType, Prisma, User } from '@prisma/client';
import {
  ACTIVITY_INCLUDE,
  ActivityMapper,
  ActivityPrismaEntity,
} from '../activities/mappers/activity.mapper';
import { recordContact } from '../activities/utils/record-contact.util';
import { FieldCryptoService } from '../crypto/field-crypto.service';
import { LeadAccessService } from '../leads/leads.access.service';
import { LiveEventsService } from '../live/live-events.service';
import { MessageAnalysisService } from '../m1/message-analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import { LiveScoringService } from '../scoring/live-scoring.service';
import { WhatsappSenderDto } from './dto/whatsapp.dto';
import {
  IncomingWhatsappMessage,
  WhatsappOwner,
} from './providers/whatsapp-provider';
import { VoiceNotesService } from './voice/voice-notes.service';

// M1 reads 10,000 characters at most
const MAX_TEXT = 10_000;
// Messages of an unknown sender wait in memory until the broker says who it is
const HELD_PER_SENDER = 20;
const HELD_SENDERS = 200;

interface SavedMessage {
  activity: ActivityPrismaEntity;
  /** Who sees this lead: the broker and their team leader. */
  readers: (string | null | undefined)[];
}

type Found = { leadId: string } | { senderId: string; isNew: boolean } | null;

/** Saves what arrives from WhatsApp, shows it on the open pages, and has the AI read it. */
@Injectable()
export class WhatsappInboxService {
  private readonly logger = new Logger(WhatsappInboxService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private readonly held = new Map<string, IncomingWhatsappMessage[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FieldCryptoService,
    private readonly mapper: ActivityMapper,
    private readonly leadAccessService: LeadAccessService,
    private readonly messageAnalysisService: MessageAnalysisService,
    private readonly liveScoringService: LiveScoringService,
    private readonly voiceNotesService: VoiceNotesService,
    private readonly liveEvents: LiveEventsService,
  ) {}

  /** One after the other for each broker, so that a chat keeps its order. Never throws. */
  receive(owner: WhatsappOwner, message: IncomingWhatsappMessage): void {
    const receivedAt = Date.now();
    const before = this.queues.get(owner.userId) ?? Promise.resolve();
    const work = before
      .then(() => this.handle(owner, message, receivedAt))
      .catch((error: unknown) => {
        // Names only: an error could repeat client text
        this.logger.error(
          `WhatsApp message not saved userId=${owner.userId}: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      })
      .finally(() => {
        if (this.queues.get(owner.userId) === work) {
          this.queues.delete(owner.userId);
        }
      });
    this.queues.set(owner.userId, work);
  }

  /** GET /whatsapp/senders: people with a hidden number, whom the broker has not named yet. */
  async listSenders(user: Pick<User, 'id'>): Promise<WhatsappSenderDto[]> {
    return this.prisma.tenant.whatsappSender.findMany({
      where: { userId: user.id, leadId: null, ignored: false },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: { id: true, name: true, lastMessageAt: true },
    });
  }

  /** POST /whatsapp/senders/:id/link: this sender is that lead, from now on. */
  async linkSender(
    senderId: string,
    leadId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<void> {
    await this.prisma.tenantTransaction(async (tx) => {
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);
      await this.updateSender(tx, senderId, user, { leadId: lead.id });
    });
    const owner = { brokerageId: user.brokerageId, userId: user.id };
    const held = this.held.get(senderId) ?? [];
    this.held.delete(senderId);
    held.forEach((message) => this.receive(owner, message));
    this.liveEvents.publish([user.id], { type: 'whatsapp-senders' });
  }

  /** POST /whatsapp/senders/:id/ignore: not a client. Their messages are never saved. */
  async ignoreSender(senderId: string, user: Pick<User, 'id'>): Promise<void> {
    await this.prisma.tenantTransaction((tx) =>
      this.updateSender(tx, senderId, user, { ignored: true, name: null }),
    );
    this.held.delete(senderId);
    this.liveEvents.publish([user.id], { type: 'whatsapp-senders' });
  }

  private async updateSender(
    tx: Prisma.TransactionClient,
    id: string,
    user: Pick<User, 'id'>,
    data: Prisma.WhatsappSenderUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.whatsappSender.updateMany({
      where: { id, userId: user.id },
      data,
    });
    if (count === 0) {
      throw new NotFoundException('Sender not found');
    }
  }

  private async handle(
    owner: WhatsappOwner,
    message: IncomingWhatsappMessage,
    receivedAt: number,
  ): Promise<void> {
    const result = await this.prisma.tenantTransactionFor(
      owner.brokerageId,
      async (tx) => {
        const found = await this.findLead(tx, owner, message);
        return found && 'leadId' in found
          ? this.save(tx, owner, found.leadId, message)
          : found;
      },
    );
    if (!result) {
      return;
    }
    if ('senderId' in result) {
      this.hold(result.senderId, message);
      if (result.isNew) {
        this.liveEvents.publish([owner.userId], { type: 'whatsapp-senders' });
      }
      return;
    }

    this.show(result);
    const { activity } = result;
    const shownAt = Date.now();
    // WhatsApp gives the time in whole seconds, so the first number is up to 1 second too high
    this.logger.log(
      `WhatsApp message shown activityId=${activity.id} whatsappMs=${receivedAt - message.sentAt.getTime()} serverMs=${shownAt - receivedAt}`,
    );
    if (message.content.kind === 'voice') {
      void this.voiceNotesService.store(
        {
          activityId: activity.id,
          leadId: activity.leadId,
          brokerageId: owner.brokerageId,
          mimeType: message.content.mimeType,
        },
        message.content.download,
        async (hasNewText) => {
          await this.showAgain(owner.brokerageId, result);
          if (hasNewText) {
            this.readAndScore(result, receivedAt);
          }
        },
      );
    } else if (!message.fromMe) {
      this.readAndScore(result, receivedAt);
    }
  }

  /**
   * The lead of this chat, among the broker's own. Somebody with a phone number that no lead has is not
   * a client, and nothing about them is saved.
   */
  private async findLead(
    tx: Prisma.TransactionClient,
    { brokerageId, userId }: WhatsappOwner,
    { client, fromMe, sentAt }: IncomingWhatsappMessage,
  ): Promise<Found> {
    if (client.phone) {
      const lead = await tx.lead.findFirst({
        where: {
          brokerageId,
          assignedToId: userId,
          phoneHash: this.crypto.blindIndex(
            this.crypto.normalizePhone(client.phone),
          ),
        },
        select: { id: true },
      });
      if (lead) {
        return { leadId: lead.id };
      }
    }
    if (!client.hiddenId) {
      return null;
    }
    const hiddenIdHash = this.crypto.blindIndex(`whatsapp:${client.hiddenId}`);
    const known = await tx.whatsappSender.findUnique({
      where: { userId_hiddenIdHash: { userId, hiddenIdHash } },
      select: {
        id: true,
        ignored: true,
        lead: { select: { id: true, assignedToId: true } },
      },
    });
    if (known?.lead) {
      // The lead can have moved to another broker since
      return known.lead.assignedToId === userId
        ? { leadId: known.lead.id }
        : null;
    }
    if (client.phone || known?.ignored || (!known && fromMe)) {
      return null;
    }
    const seen = {
      lastMessageAt: sentAt,
      ...(client.name ? { name: client.name.slice(0, 80) } : {}),
    };
    const { id } = known
      ? await tx.whatsappSender.update({ where: { id: known.id }, data: seen })
      : await tx.whatsappSender.create({
          data: { brokerageId, userId, hiddenIdHash, ...seen },
        });
    return { senderId: id, isNew: !known };
  }

  /** Null when it was saved before: WhatsApp can deliver a message twice, for example after a reconnect. */
  private async save(
    tx: Prisma.TransactionClient,
    { brokerageId, userId }: WhatsappOwner,
    leadId: string,
    message: IncomingWhatsappMessage,
  ): Promise<SavedMessage | null> {
    // The lock keeps the lead with this broker, and the same message out, until the end
    await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;
    const direction = message.fromMe
      ? ActivityDirection.OUTBOUND
      : ActivityDirection.INBOUND;
    const lead = await tx.lead.findFirst({
      where: { id: leadId, assignedToId: userId },
      select: {
        id: true,
        status: true,
        brokerageId: true,
        assignedTo: { select: { team: { select: { leaderId: true } } } },
        activities: {
          where: { direction, whatsappMessageId: message.id },
          select: { id: true },
        },
      },
    });
    if (!lead || lead.activities.length > 0) {
      return null;
    }

    if (message.fromMe) {
      await recordContact(tx, {
        lead,
        userId,
        occurredAt: message.sentAt,
        type: ActivityType.WHATSAPP,
      });
    }
    const { content } = message;
    const activity = await tx.activity.create({
      data: {
        brokerageId,
        leadId,
        userId,
        type: ActivityType.WHATSAPP,
        direction,
        occurredAt: message.sentAt,
        whatsappMessageId: message.id,
        ...(content.kind === 'text'
          ? { content: content.text.slice(0, MAX_TEXT) }
          : {
              voiceNote: {
                create: {
                  brokerageId,
                  seconds: content.seconds,
                  mimeType: content.mimeType,
                },
              },
            }),
      },
      include: ACTIVITY_INCLUDE,
    });
    if (!message.fromMe && content.kind === 'text') {
      await this.messageAnalysisService.createPending(tx, {
        brokerageId,
        leadId,
        activityId: activity.id,
      });
    }
    return { activity, readers: [userId, lead.assignedTo?.team?.leaderId] };
  }

  private hold(senderId: string, message: IncomingWhatsappMessage): void {
    const messages = this.held.get(senderId) ?? [];
    this.held.delete(senderId);
    this.held.set(senderId, [...messages, message].slice(-HELD_PER_SENDER));
    const oldest = this.held.keys().next();
    if (this.held.size > HELD_SENDERS && !oldest.done) {
      this.held.delete(oldest.value);
    }
  }

  private show({ activity, readers }: SavedMessage): void {
    this.liveEvents.publish(readers, {
      type: 'message',
      leadId: activity.leadId,
      activity: this.mapper.toDto(activity),
    });
  }

  private async showAgain(
    brokerageId: string,
    { activity, readers }: SavedMessage,
  ): Promise<void> {
    const now = await this.prisma.tenantTransactionFor(brokerageId, (tx) =>
      tx.activity.findUnique({
        where: { id: activity.id },
        include: ACTIVITY_INCLUDE,
      }),
    );
    if (now) {
      this.show({ activity: now, readers });
    }
  }

  private readAndScore(
    { activity, readers }: SavedMessage,
    receivedAt: number,
  ): void {
    const { leadId, brokerageId } = activity;
    void this.liveScoringService.readAndScore(brokerageId, leadId, (scored) => {
      this.liveEvents.publish(readers, { type: 'lead', leadId });
      if (scored) {
        this.logger.log(
          `WhatsApp message scored activityId=${activity.id} serverMs=${Date.now() - receivedAt}`,
        );
      }
    });
  }
}
