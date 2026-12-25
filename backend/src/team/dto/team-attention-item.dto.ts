import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const TEAM_ATTENTION_KINDS = [
  'unreplied',
  'at_capacity',
  'stale_pattern',
  'visit_tomorrow',
] as const;

export type TeamAttentionKind = (typeof TEAM_ATTENTION_KINDS)[number];

export class TeamAttentionParamsDto {
  @ApiPropertyOptional({ description: 'Elapsed active minutes (unreplied)' })
  minutes?: number;

  @ApiPropertyOptional({ description: 'Open leads count (at_capacity)' })
  active?: number;

  @ApiPropertyOptional({ description: 'Role capacity threshold (at_capacity)' })
  capacity?: number;

  @ApiPropertyOptional({ description: 'Stale leads count (stale_pattern)' })
  count?: number;

  @ApiPropertyOptional({
    description: 'Scheduled visit ISO timestamp (visit_tomorrow)',
  })
  scheduledAt?: string;

  @ApiPropertyOptional({ description: 'Project ID (visit_tomorrow)' })
  projectId?: string;

  @ApiPropertyOptional({ description: 'Project name (visit_tomorrow)' })
  projectName?: string;
}

export class TeamAttentionItemDto {
  @ApiProperty({ description: 'Deterministic attention item identifier' })
  id!: string;

  @ApiProperty({ enum: TEAM_ATTENTION_KINDS, description: 'Attention item kind' })
  kind!: TeamAttentionKind;

  @ApiProperty({ description: 'Team member user ID' })
  brokerId!: string;

  @ApiPropertyOptional({
    description: 'Associated lead ID (CUID), when applicable',
  })
  leadId?: string;

  @ApiProperty({ type: TeamAttentionParamsDto, description: 'Kind-specific metadata' })
  params!: TeamAttentionParamsDto;

  @ApiPropertyOptional({
    type: Date,
    description: 'Latest NUDGE timestamp from this leader to this broker (for lead when given)',
  })
  nudgedAt?: Date;
}
