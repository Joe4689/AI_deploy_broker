import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';
import { PropertyOptionDto } from './property-option.dto';

export class LeadSummaryAfterShareDto {
  @ApiProperty({ example: 'clh1lead0000000000000001' })
  id: string;

  @ApiProperty({ enum: LeadStatus, example: LeadStatus.PROPERTIES_SENT })
  status: LeadStatus;

  @ApiPropertyOptional({ example: '2026-10-24T00:00:00.000Z', nullable: true })
  lastContactedAt: Date | null;
}

export class WhatsAppPayloadDto {
  @ApiProperty({
    example: 'أهلاً أحمد،\n\nPalma Apartment - Palm Hills/New Cairo - 9.0M - 11.0M EGP - 3 غرف - تسليم 2028',
  })
  text: string;

  @ApiProperty({
    example: 'https://wa.me/201011110001?text=...',
  })
  url: string;
}

export class SharePropertyOptionsResponseDto {
  @ApiProperty({ type: [PropertyOptionDto] })
  options: PropertyOptionDto[];

  @ApiProperty({ type: () => LeadSummaryAfterShareDto })
  lead: LeadSummaryAfterShareDto;

  @ApiPropertyOptional({ type: () => WhatsAppPayloadDto, nullable: true })
  whatsapp: WhatsAppPayloadDto | null;
}
