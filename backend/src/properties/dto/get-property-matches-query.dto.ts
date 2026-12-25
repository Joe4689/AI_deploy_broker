import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class GetPropertyMatchesQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: 'Include properties that were already shared with this lead (default: false)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeShared?: boolean = false;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 20,
    default: 10,
    description: 'Maximum number of ranked property matches to return (1 to 20)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number = 10;
}
