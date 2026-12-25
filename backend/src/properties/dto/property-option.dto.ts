import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PropertyFeedback, ShareChannel } from '@prisma/client';
import { PropertyListItemDto } from './property-list-item.dto';

export class PropertyOptionSentByUserDto {
  @ApiProperty({ example: 'usr-cairo-broker-1' })
  id: string;

  @ApiProperty({ example: 'Amr Hassan' })
  fullName: string;
}

export class PropertyOptionDto {
  @ApiProperty({ example: 'clh1opt00000000000000001' })
  id: string;

  @ApiProperty({ example: 'clh1lead0000000000000001' })
  leadId: string;

  @ApiProperty({ example: 'clh1prop0000000000000001' })
  propertyId: string;

  @ApiProperty({ enum: ShareChannel, example: ShareChannel.WHATSAPP })
  channel: ShareChannel;

  @ApiProperty({ example: 1 })
  sendCount: number;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  firstSentAt: Date;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  lastSentAt: Date;

  @ApiProperty({ enum: PropertyFeedback, example: PropertyFeedback.PENDING })
  feedback: PropertyFeedback;

  @ApiPropertyOptional({ example: 'Client wants to visit next Tuesday', nullable: true })
  feedbackNote: string | null;

  @ApiPropertyOptional({ example: '2026-10-24T00:00:00.000Z', nullable: true })
  feedbackAt: Date | null;

  @ApiProperty({ type: () => PropertyListItemDto })
  property: PropertyListItemDto;

  @ApiProperty({ type: () => PropertyOptionSentByUserDto })
  sentBy: PropertyOptionSentByUserDto;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  updatedAt: Date;
}
