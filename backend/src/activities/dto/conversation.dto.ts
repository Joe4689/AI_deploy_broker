import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ActivityDto } from './activity.dto';

export class GetConversationsQueryDto {
  @ApiPropertyOptional({
    description: 'A name, a phone number, or words from any message',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ConversationDto {
  @ApiProperty()
  leadId!: string;

  @ApiProperty({ type: () => ActivityDto, description: 'The last message' })
  last!: ActivityDto;
}
