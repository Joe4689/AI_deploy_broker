import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { getCairoDayBounds } from '../leads/utils/cairo-date.util';
import { M1PaidCall } from '../m1/m1.types';
import { PrismaService } from '../prisma/prisma.service';
import { AiCostsDto, GetAiCostsQueryDto } from './dto/ai-costs.dto';

interface CostRow {
  date: string;
  model: string;
  costUsd: number;
  calls: number;
  callsWithoutCost: number;
}

const cairoDay = (date: string) =>
  getCairoDayBounds(new Date(`${date}T12:00:00Z`));

@Injectable()
export class AiCostsService {
  private readonly logger = new Logger(AiCostsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Saves paid calls. Never throws: the message was read, and that must not be lost. */
  async record(brokerageId: string, calls: M1PaidCall[]): Promise<void> {
    try {
      await this.prisma.tenantTransactionFor(brokerageId, (tx) =>
        tx.aiCall.createMany({
          data: calls.map((call) => ({ ...call, brokerageId })),
        }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `Paid calls not saved: ${JSON.stringify(calls)} (${
          error instanceof Error ? error.name : 'unknown'
        })`,
      );
    }
  }

  /** GET /ai-costs: both days are included, and a day starts at midnight in Cairo. */
  async getCosts({ from, to }: GetAiCostsQueryDto): Promise<AiCostsDto> {
    if (from > to) {
      throw new BadRequestException('from must not be after to');
    }
    const start = cairoDay(from).startOfDay;
    const end = cairoDay(to).endOfDay;
    const rows = await this.prisma.tenantTransaction(
      (tx) => tx.$queryRaw<CostRow[]>`
        SELECT to_char("calledAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS "date",
               "model",
               COALESCE(SUM("costUsd"), 0)::float8 AS "costUsd",
               COUNT(*)::int AS "calls",
               (COUNT(*) - COUNT("costUsd"))::int AS "callsWithoutCost"
        FROM "ai_calls"
        WHERE "calledAt" BETWEEN ${start} AND ${end}
        GROUP BY 1, 2
        ORDER BY 1, 2`,
    );
    return {
      total: addUp(rows),
      models: groupBy(rows, 'model').sort((a, b) => b.costUsd - a.costUsd),
      days: groupBy(rows, 'date'),
    };
  }
}

type Cost = Pick<CostRow, 'costUsd' | 'calls' | 'callsWithoutCost'>;

function addUp(rows: CostRow[]): Cost {
  const sum = (field: keyof Cost) =>
    rows.reduce((total, row) => total + row[field], 0);
  return {
    costUsd: sum('costUsd'),
    calls: sum('calls'),
    callsWithoutCost: sum('callsWithoutCost'),
  };
}

function groupBy<K extends 'date' | 'model'>(
  rows: CostRow[],
  key: K,
): (Cost & Record<K, string>)[] {
  return [...new Set(rows.map((row) => row[key]))].map((value) => ({
    [key]: value,
    ...addUp(rows.filter((row) => row[key] === value)),
  })) as (Cost & Record<K, string>)[];
}
