import { ApiProperty } from '@nestjs/swagger';
import { AiFeedbackTarget } from '@prisma/client';
import { IsIn, IsString, Matches } from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import {
  PROFILE_UPDATE_ACTIONS,
  type ProfileUpdateAction,
} from '../ai-feedback.constants';

export class ProfileUpdateFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.PROFILE_UPDATE] })
  @IsIn([AiFeedbackTarget.PROFILE_UPDATE])
  target!: typeof AiFeedbackTarget.PROFILE_UPDATE;

  @ApiProperty({ description: 'Inbound WhatsApp activity ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'activityId must be a valid CUID' })
  activityId!: string;

  @ApiProperty({
    enum: PROFILE_UPDATE_ACTIONS,
    description: 'Feedback action on the profile update',
  })
  @IsIn(PROFILE_UPDATE_ACTIONS)
  action!: ProfileUpdateAction;
}
