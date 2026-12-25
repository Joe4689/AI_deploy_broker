import { isDeepStrictEqual } from 'node:util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SaveScoringRulesDto, ScoringRulesDto } from './dto/scoring-rules.dto';
import {
  findPointsProblems,
  ScoringPoints,
  THESIS_POINTS,
} from './scoring-points';

type Actor = Pick<User, 'id' | 'brokerageId'>;

export interface TeamRules {
  id: string;
  version: number;
  points: ScoringPoints;
}

@Injectable()
export class ScoringRulesService {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /scoring-rules: the points of the team the caller leads or is in. */
  async getRules(user: Actor): Promise<ScoringRulesDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const { ledTeam, teamId } = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { teamId: true, ledTeam: { select: { id: true } } },
      });
      return this.toDto(tx, ledTeam?.id ?? teamId, ledTeam !== null);
    });
  }

  /** PUT /scoring-rules: adds a version for the team the caller leads. */
  async saveRules(
    user: Actor,
    { basedOnVersion, points }: SaveScoringRulesDto,
  ): Promise<ScoringRulesDto> {
    const problems = findPointsProblems(points);
    if (problems.length > 0) {
      throw new BadRequestException(problems);
    }
    return this.prisma.tenantTransaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { leaderId: user.id },
        select: { id: true },
      });
      if (!team) {
        throw new NotFoundException('Team not found');
      }
      // Two saves at once: the second one waits here, then sees the new version
      await tx.$executeRaw`SELECT id FROM teams WHERE id = ${team.id} FOR NO KEY UPDATE`;
      const current = (await this.findForTeams(tx, [team.id])).get(team.id);
      const version = current?.version ?? 0;
      if (version !== basedOnVersion) {
        throw new ConflictException({
          code: 'RULES_CHANGED',
          message: 'Someone saved new points after this page was loaded',
        });
      }
      if (!isDeepStrictEqual(points, current?.points ?? THESIS_POINTS)) {
        await tx.scoringRules.create({
          data: {
            brokerageId: user.brokerageId,
            teamId: team.id,
            version: version + 1,
            points: points as unknown as Prisma.InputJsonValue,
            savedById: user.id,
          },
        });
      }
      return this.toDto(tx, team.id, true);
    });
  }

  /** The newest saved points of each team. A team that saved none is not in the map. */
  async findForTeams(
    tx: Prisma.TransactionClient,
    teamIds: string[],
  ): Promise<Map<string, TeamRules>> {
    const rows = await tx.scoringRules.findMany({
      where: { teamId: { in: teamIds } },
      orderBy: [{ teamId: 'asc' }, { version: 'desc' }],
      distinct: ['teamId'],
      select: { id: true, teamId: true, version: true, points: true },
    });
    return new Map(
      rows.map(({ teamId, points, ...row }) => [
        teamId,
        { ...row, points: points as unknown as ScoringPoints },
      ]),
    );
  }

  private async toDto(
    tx: Prisma.TransactionClient,
    teamId: string | null,
    canEdit: boolean,
  ): Promise<ScoringRulesDto> {
    const saved = teamId
      ? await tx.scoringRules.findFirst({
          where: { teamId },
          orderBy: { version: 'desc' },
          select: {
            version: true,
            points: true,
            savedAt: true,
            savedBy: { select: { id: true, fullName: true } },
          },
        })
      : null;
    return {
      version: saved?.version ?? 0,
      points: (saved?.points as unknown as ScoringPoints) ?? THESIS_POINTS,
      thesisPoints: THESIS_POINTS,
      canEdit,
      savedAt: saved?.savedAt ?? null,
      savedBy: saved?.savedBy ?? null,
    };
  }
}
