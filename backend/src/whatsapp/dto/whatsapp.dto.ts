import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import type {
  WhatsappOffReason,
  WhatsappState,
} from '../providers/whatsapp-provider';

export class WhatsappConnectionDto {
  @ApiProperty({
    enum: [
      'NOT_SET_UP',
      'OFF',
      'CONNECTING',
      'SCAN_QR',
      'CONNECTED',
      'RECONNECTING',
    ],
    description: 'NOT_SET_UP when the server has no WHATSAPP_PROVIDER',
  })
  status!: WhatsappState['status'] | 'NOT_SET_UP';

  @ApiPropertyOptional({
    description:
      'The QR code to draw while SCAN_QR. It changes about every 20 to 60 seconds',
  })
  qr?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The connected number',
  })
  phone?: string | null;

  @ApiPropertyOptional({
    enum: [
      'QR_EXPIRED',
      'LOGGED_OUT',
      'REFUSED_BY_WHATSAPP',
      'USED_ELSEWHERE',
      'OUTDATED',
      'FAILED',
    ],
    description: 'Why it is OFF, when the user did not turn it off',
  })
  reason?: WhatsappOffReason;
}

export class WhatsappSenderDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The name this person chose on WhatsApp',
  })
  name!: string | null;

  @ApiProperty()
  lastMessageAt!: Date;
}

export class LinkWhatsappSenderDto {
  @ApiProperty({ description: "One of the caller's own leads" })
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;
}

export class SimulatedMessageDto {
  @ApiPropertyOptional({
    description: "The client's number. Leave it out for a hidden number",
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  hiddenId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ description: 'Send the same ID again for a repeat' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @ApiPropertyOptional({ description: 'Written by the broker, on their phone' })
  @IsOptional()
  @IsBoolean()
  fromMe?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @ApiPropertyOptional({
    description: 'Makes it a voice note (a beep) of this many seconds',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  voiceSeconds?: number;
}
