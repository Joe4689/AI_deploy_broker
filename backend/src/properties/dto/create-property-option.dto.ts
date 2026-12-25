import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShareChannel } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class CreatePropertyOptionDto {
  @ApiProperty({
    type: [String],
    description: 'Array of 1 to 10 unique property CUIDs',
    example: ['clh1prop0000000000000001'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(CUID_REGEX, {
    each: true,
    message: 'Each propertyId must be a valid CUID',
  })
  propertyIds: string[];

  @ApiProperty({
    enum: ShareChannel,
    description: 'Channel through which the options are shared',
    example: ShareChannel.WHATSAPP,
  })
  @IsEnum(ShareChannel)
  channel: ShareChannel;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Optional custom message from broker to the lead',
    example: 'Please check these handpicked units matching your criteria.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters()
  message?: string;
}
