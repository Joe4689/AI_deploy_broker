import { ApiProperty } from '@nestjs/swagger';
import { AiFeedbackTarget } from '@prisma/client';
import { IsBoolean, IsIn, IsString, Matches } from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { REACTION_TYPES, type ReactionType } from '../ai-feedback.constants';

export class ReactionFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.REACTION] })
  @IsIn([AiFeedbackTarget.REACTION])
  target!: typeof AiFeedbackTarget.REACTION;

  @ApiProperty({ description: 'Lead ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;

  @ApiProperty({ description: 'Property ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'propertyId must be a valid CUID' })
  propertyId!: string;

  @ApiProperty({
    enum: REACTION_TYPES,
    description: 'Client or broker reaction to the property suggestion',
  })
  @IsIn(REACTION_TYPES)
  reaction!: ReactionType;

  @ApiProperty({ description: 'Whether the property suggestion was accepted' })
  @IsBoolean()
  accepted!: boolean;
}
