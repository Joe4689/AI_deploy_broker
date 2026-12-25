import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { TargetStatus } from '../projection.util';

export class TeamTargetQuarterDto {
  @ApiProperty({ example: 'Q4 2026' })
  label!: string;

  @ApiProperty({ type: Date })
  start!: Date;

  @ApiProperty({ type: Date })
  end!: Date;
}

export class TeamTargetProjectionDto {
  @ApiProperty({ example: 9 })
  min!: number;

  @ApiProperty({ example: 12 })
  max!: number;
}

export class TeamTargetRowDto {
  @ApiProperty({ example: 'usr-cairo-broker-1' })
  userId!: string;

  @ApiProperty({ example: 'Amr Hassan' })
  fullName!: string;

  @ApiProperty({ example: false })
  isYou!: boolean;

  @ApiProperty({ example: 16 })
  target!: number;

  @ApiProperty({ example: 7 })
  closed!: number;

  @ApiProperty({ type: TeamTargetProjectionDto })
  projected!: TeamTargetProjectionDto;

  @ApiProperty({ enum: ['ahead', 'on_track', 'at_risk', 'behind'] })
  status!: TargetStatus;
}

export class TeamTargetTotalsDto {
  @ApiProperty({ example: 48 })
  target!: number;

  @ApiProperty({ example: 12 })
  closed!: number;

  @ApiProperty({ type: TeamTargetProjectionDto })
  projected!: TeamTargetProjectionDto;
}

export class TeamTargetsResponseDto {
  @ApiProperty({ type: TeamTargetQuarterDto })
  quarter!: TeamTargetQuarterDto;

  @ApiProperty({ example: 48 })
  teamTarget!: number;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 360000000 })
  salesValue!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Sales manager' })
  setBy!: string | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  savedAt!: Date | null;

  @ApiProperty({ type: [TeamTargetRowDto] })
  rows!: TeamTargetRowDto[];

  @ApiProperty({ type: TeamTargetTotalsDto })
  totals!: TeamTargetTotalsDto;
}
