import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class ChangeLeadStatusDto {
  @ApiProperty({ enum: LeadStatus, description: 'New pipeline status' })
  @IsEnum(LeadStatus)
  status!: LeadStatus;

  @ApiPropertyOptional({
    minLength: 3,
    maxLength: 500,
    description: 'Reason why lead was lost (required 3-500 chars if status=LOST; rejected otherwise)',
  })
  @ValidateIf((o) => o.status === LeadStatus.LOST)
  @IsNotEmpty({ message: 'lostReason is required when status is LOST' })
  @IsString()
  @Length(3, 500)
  @NoControlCharacters()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  lostReason?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Optional note describing reason for status change (max 1000 chars)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
