import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MessageAnalysisStatus,
  Prisma,
  PropertyType,
  User,
} from '@prisma/client';
import { LeadDetailDto } from '../leads/dto/lead-detail.dto';
import { LeadAccessService } from '../leads/leads.access.service';
import {
  LEAD_INCLUDE,
  LeadMapper,
  toNullableNumber,
} from '../leads/mappers/lead.mapper';
import { PrismaService } from '../prisma/prisma.service';
import {
  AiSuggestionAnalysisDto,
  DismissAiSuggestionResponseDto,
} from './dto/ai-suggestion.dto';
import { ApplyAiSuggestionsDto } from './dto/apply-ai-suggestions.dto';
import { M1Slot } from './m1.types';
import { mapSuggestions } from './suggestions.mapper';

const AI_SUGGESTIONS_LIST_LIMIT = 20;
const MESSAGE_EXCERPT_MAX_CHARS = 120;
const MAX_BUDGET_EGP = 1_000_000_000;
const MAX_PREFERRED_AREAS = 10;

@Injectable()
export class AiSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly leadMapper: LeadMapper,
  ) {}

  /**
   * Lists up to 20 unresolved readings for a readable lead, newest first. One that failed has nothing
   * to suggest and needs review.
   */
  async listSuggestions(
    leadId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    includeResolved = false,
  ): Promise<AiSuggestionAnalysisDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const analyses = await this.prisma.tenant.messageAnalysis.findMany({
      where: {
        leadId: lead.id,
        status: { not: MessageAnalysisStatus.PENDING },
        ...(includeResolved ? {} : { suggestionsResolvedAt: null }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: AI_SUGGESTIONS_LIST_LIMIT,
      select: {
        id: true,
        activityId: true,
        status: true,
        createdAt: true,
        intents: true,
        slots: true,
        abstained: true,
        abstainReason: true,
        traceId: true,
        modelVersion: true,
        intentProvider: true,
        suggestionsResolvedAt: true,
        activity: {
          select: {
            content: true,
          },
        },
      },
    });

    return analyses.map((analysis) => {
      const failed = analysis.status === MessageAnalysisStatus.FAILED;
      const abstained = failed || (analysis.abstained ?? false);
      const resolved = analysis.suggestionsResolvedAt !== null;
      const mapped = mapSuggestions(parseStoredSlots(analysis.slots), lead);

      return {
        analysisId: analysis.id,
        activityId: analysis.activityId,
        createdAt: analysis.createdAt,
        messageExcerpt: (analysis.activity.content ?? '').slice(
          0,
          MESSAGE_EXCERPT_MAX_CHARS,
        ),
        intents: analysis.intents,
        suggestions: abstained || resolved ? [] : mapped.suggestions,
        details: mapped.details,
        abstained,
        abstainReason: failed ? 'processing_failed' : analysis.abstainReason,
        needsReview: abstained,
        traceId: analysis.traceId,
        modelVersion: analysis.modelVersion,
        intentProvider: analysis.intentProvider,
        resolvedAt: analysis.suggestionsResolvedAt,
      };
    });
  }

  /**
   * Applies selected AI suggestions to the lead and resolves the analysis atomically (assignee only).
   */
  async applySuggestions(
    leadId: string,
    analysisId: string,
    dto: ApplyAiSuggestionsDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadDetailDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);

      const analysis = await tx.messageAnalysis.findUnique({
        where: { id: analysisId },
        select: {
          id: true,
          leadId: true,
          status: true,
          abstained: true,
          slots: true,
          suggestionsResolvedAt: true,
        },
      });

      if (
        !analysis ||
        analysis.leadId !== lead.id ||
        analysis.status !== MessageAnalysisStatus.DONE
      ) {
        throw new NotFoundException('AI analysis not found');
      }

      if (analysis.abstained) {
        throw new ConflictException(
          'Cannot apply suggestions from an abstained analysis',
        );
      }

      if (analysis.suggestionsResolvedAt !== null) {
        throw new ConflictException(
          'AI suggestions for this analysis have already been resolved',
        );
      }

      const { suggestions } = mapSuggestions(
        parseStoredSlots(analysis.slots),
        lead,
      );

      const requestedFields = new Set(dto.fields);
      for (const field of requestedFields) {
        if (!suggestions.some((s) => s.field === field)) {
          throw new ConflictException(
            `No applicable suggestion for field "${field}"`,
          );
        }
      }

      const updateData: Prisma.LeadUpdateInput = {};

      if (requestedFields.has('propertyType')) {
        const propertyTypeSuggestion = suggestions.find(
          (s) => s.field === 'propertyType',
        )!;
        updateData.propertyType = propertyTypeSuggestion.value as PropertyType;
      }

      if (requestedFields.has('preferredAreas')) {
        const areaAdditions = suggestions
          .filter((s) => s.field === 'preferredAreas')
          .map((s) => String(s.value).trim());
        const mergedAreas = Array.from(
          new Set([
            ...lead.preferredAreas.map((a) => a.trim()),
            ...areaAdditions,
          ]),
        );
        if (mergedAreas.length > MAX_PREFERRED_AREAS) {
          throw new BadRequestException(
            'preferredAreas cannot exceed 10 items',
          );
        }
        updateData.preferredAreas = mergedAreas;
      }

      if (requestedFields.has('budgetMax')) {
        const budgetSuggestion = suggestions.find(
          (s) => s.field === 'budgetMax',
        )!;
        const nextBudgetMax = Number(budgetSuggestion.value);
        if (
          !Number.isFinite(nextBudgetMax) ||
          nextBudgetMax < 0 ||
          nextBudgetMax > MAX_BUDGET_EGP
        ) {
          throw new BadRequestException(
            'budgetMax must be between 0 and 1,000,000,000',
          );
        }
        const effectiveMin = toNullableNumber(lead.budgetMin);
        if (effectiveMin !== null && effectiveMin > nextBudgetMax) {
          throw new BadRequestException('budgetMin cannot exceed budgetMax');
        }
        updateData.budgetMax = nextBudgetMax;
      }

      const resolved = await tx.messageAnalysis.updateMany({
        where: {
          id: analysis.id,
          suggestionsResolvedAt: null,
        },
        data: {
          suggestionsResolvedAt: new Date(),
        },
      });
      if (resolved.count === 0) {
        throw new ConflictException(
          'AI suggestions for this analysis have already been resolved',
        );
      }

      const updatedLead = await tx.lead.update({
        where: {
          id: lead.id,
          assignedToId: user.id,
        },
        data: updateData,
        include: LEAD_INCLUDE,
      });

      return this.leadMapper.toDetailDto(updatedLead);
    });
  }

  /**
   * Dismisses an unresolved reading (including abstained and failed ones) for a writable lead.
   */
  async dismissSuggestions(
    leadId: string,
    analysisId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<DismissAiSuggestionResponseDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);

      const analysis = await tx.messageAnalysis.findUnique({
        where: { id: analysisId },
        select: {
          id: true,
          leadId: true,
          status: true,
        },
      });

      if (
        !analysis ||
        analysis.leadId !== lead.id ||
        analysis.status === MessageAnalysisStatus.PENDING
      ) {
        throw new NotFoundException('AI analysis not found');
      }

      const resolvedAt = new Date();
      const resolved = await tx.messageAnalysis.updateMany({
        where: {
          id: analysis.id,
          suggestionsResolvedAt: null,
        },
        data: {
          suggestionsResolvedAt: resolvedAt,
        },
      });
      if (resolved.count === 0) {
        throw new ConflictException(
          'AI suggestions for this analysis have already been resolved',
        );
      }

      return {
        analysisId: analysis.id,
        resolvedAt,
      };
    });
  }
}

function parseStoredSlots(rawSlots: Prisma.JsonValue | null): M1Slot[] {
  if (!Array.isArray(rawSlots)) {
    return [];
  }
  const slots: M1Slot[] = [];
  for (const item of rawSlots) {
    if (
      typeof item === 'object' &&
      item !== null &&
      !Array.isArray(item) &&
      typeof (item as Record<string, unknown>).name === 'string' &&
      typeof (item as Record<string, unknown>).confidence === 'number'
    ) {
      slots.push(item as unknown as M1Slot);
    }
  }
  return slots;
}
