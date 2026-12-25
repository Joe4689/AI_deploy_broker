import { Injectable } from '@nestjs/common';
import { SystemPrismaService } from './system-prisma.service';

@Injectable()
export class BrokeragesDirectory {
  constructor(private readonly systemPrisma: SystemPrismaService) {}

  /**
   * Pre-tenant lookup selecting only the IDs of active brokerages.
   * Used strictly by reminder generation to iterate brokerages before entering tenant context.
   */
  async listActiveIds(): Promise<string[]> {
    const brokerages = await this.systemPrisma.brokerage.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    return brokerages.map((b) => b.id);
  }

  /**
   * Every brokerage id, active or not. Used only by the notification retention purge: an
   * inactive brokerage's old notifications (which contain lead names) must still expire.
   */
  async listAllIds(): Promise<string[]> {
    const brokerages = await this.systemPrisma.brokerage.findMany({
      select: { id: true },
    });
    return brokerages.map((b) => b.id);
  }
}
