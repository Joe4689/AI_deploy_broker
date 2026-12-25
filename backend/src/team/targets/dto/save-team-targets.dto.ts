import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { NoControlCharacters } from '../../../common/validation/no-control-characters.decorator';
import {
  USER_ID_MAX_LENGTH,
  USER_ID_REGEX,
} from '../../../common/validation/user-id.constant';

export class SaveTeamTargetRowDto {
  @ApiProperty({
    description: 'Team member user ID',
    example: 'usr-cairo-broker-1',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(USER_ID_MAX_LENGTH)
  @NoControlCharacters()
  @Matches(USER_ID_REGEX, {
    message:
      'userId must contain only alphanumeric characters, hyphens, or underscores',
  })
  userId!: string;

  @ApiProperty({
    description: 'Deals target allocated to this member (0–999)',
    minimum: 0,
    maximum: 999,
    example: 16,
  })
  @IsInt()
  @Min(0)
  @Max(999)
  target!: number;
}

export class SaveTeamTargetsDto {
  @ApiProperty({
    type: [SaveTeamTargetRowDto],
    description: 'Target split rows for every active team member (including leader)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SaveTeamTargetRowDto)
  rows!: SaveTeamTargetRowDto[];
}
