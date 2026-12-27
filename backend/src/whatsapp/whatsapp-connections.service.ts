import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { LiveEventsService } from '../live/live-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappConnectionDto } from './dto/whatsapp.dto';
import {
  WhatsappLink,
  WhatsappOwner,
  WhatsappProvider,
  WhatsappState,
} from './providers/whatsapp-provider';
import { WhatsappInboxService } from './whatsapp-inbox.service';

interface Connection {
  state: WhatsappState;
  link?: Promise<WhatsappLink>;
}

/** One WhatsApp number for each broker, held open by this process. Run one server only (docs/adr/0013). */
@Injectable()
export class WhatsappConnectionsService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(WhatsappConnectionsService.name);
  private readonly connections = new Map<string, Connection>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: WhatsappInboxService,
    private readonly liveEvents: LiveEventsService,
    @Optional() private readonly provider?: WhatsappProvider,
  ) {}

  /** Numbers that were connected before connect again, and collect what they missed. */
  async onApplicationBootstrap(): Promise<void> {
    for (const owner of (await this.provider?.listSaved()) ?? []) {
      const user = await this.prisma.tenantTransactionFor(
        owner.brokerageId,
        (tx) =>
          tx.user.findFirst({
            where: { id: owner.userId, isActive: true },
            select: { id: true },
          }),
      );
      if (user) {
        this.open(owner);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    const open = [...this.connections.values()];
    this.connections.clear();
    await Promise.allSettled(
      open.map(async ({ link }) => (await link)?.close()),
    );
  }

  /** GET /whatsapp/connection */
  get(user: Pick<User, 'id'>): WhatsappConnectionDto {
    return this.provider
      ? (this.connections.get(user.id)?.state ?? { status: 'OFF' })
      : { status: 'NOT_SET_UP' };
  }

  /** POST /whatsapp/connection. Pressing twice keeps the first connection. */
  connect(user: Pick<User, 'id' | 'brokerageId'>): WhatsappConnectionDto {
    if (!this.provider) {
      throw new ServiceUnavailableException({
        code: 'WHATSAPP_NOT_CONFIGURED',
        message: 'WhatsApp is not set up on this server',
      });
    }
    if (this.get(user).status === 'OFF') {
      this.open({ brokerageId: user.brokerageId, userId: user.id });
    }
    return this.get(user);
  }

  /** DELETE /whatsapp/connection: removes BrokerIQ from the phone's linked devices. */
  async disconnect(user: Pick<User, 'id'>): Promise<WhatsappConnectionDto> {
    const connection = this.connections.get(user.id);
    if (connection) {
      this.connections.delete(user.id);
      try {
        await (await connection.link)?.unlink();
      } catch (error: unknown) {
        this.logFailure(user.id, error);
      }
      this.publish(user.id);
    }
    return this.get(user);
  }

  private open(owner: WhatsappOwner): void {
    const connection: Connection = { state: { status: 'CONNECTING' } };
    this.connections.set(owner.userId, connection);
    const setState = (state: WhatsappState) => {
      // Not for an event of a connection that was closed or replaced since
      if (this.connections.get(owner.userId) === connection) {
        connection.state = state;
        this.publish(owner.userId);
      }
    };
    connection.link = this.provider!.open(owner, {
      onState: setState,
      onMessage: (message) => this.inbox.receive(owner, message),
    });
    connection.link.catch((error: unknown) => {
      this.logFailure(owner.userId, error);
      setState({ status: 'OFF', reason: 'FAILED' });
    });
  }

  private publish(userId: string): void {
    this.liveEvents.publish([userId], {
      type: 'whatsapp',
      connection: this.get({ id: userId }),
    });
  }

  private logFailure(userId: string, error: unknown): void {
    this.logger.error(
      `WhatsApp connection failed userId=${userId}: ${error instanceof Error ? error.name : 'unknown'}`,
    );
  }
}
