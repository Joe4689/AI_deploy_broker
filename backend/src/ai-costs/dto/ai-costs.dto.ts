import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, Matches } from 'class-validator';

const DAY = { example: '2026-12-25', format: 'date' };

export class GetAiCostsQueryDto {
  @ApiProperty({ ...DAY, description: 'First day, in Cairo' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'from must be a real date' })
  from!: string;

  @ApiProperty({ ...DAY, description: 'Last day, in Cairo, included' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'to must be a real date' })
  to!: string;
}

export class AiCostDto {
  @ApiProperty({ description: 'US dollars that the provider reported' })
  costUsd!: number;

  @ApiProperty({ description: 'Calls to a paid model' })
  calls!: number;

  @ApiProperty({
    description:
      'Calls whose cost the provider did not report, such as a timeout. They are not in costUsd',
  })
  callsWithoutCost!: number;
}

export class ModelCostDto extends AiCostDto {
  @ApiProperty({ example: 'typesafe/jev-1.16' })
  model!: string;
}

export class DayCostDto extends AiCostDto {
  @ApiProperty({ ...DAY, description: 'Day in Cairo' })
  date!: string;
}

export class AiCostsDto {
  @ApiProperty({ type: () => AiCostDto })
  total!: AiCostDto;

  @ApiProperty({ type: () => [ModelCostDto], description: 'Highest first' })
  models!: ModelCostDto[];

  @ApiProperty({
    type: () => [DayCostDto],
    description: 'Oldest first, without the days that had no call',
  })
  days!: DayCostDto[];
}
