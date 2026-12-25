import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { GetTeamCoachingQueryDto } from './get-team-coaching-query.dto';

export class GetMeCoachingQueryDto extends GetTeamCoachingQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    description:
      'When true, return only sessions that have at least one OPEN action item',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  openItemsOnly?: boolean;
}
