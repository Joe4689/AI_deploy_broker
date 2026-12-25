import { ApiProperty } from '@nestjs/swagger';

export class NudgeMemberResponseDto {
  @ApiProperty({
    type: Date,
    description: 'Timestamp when the nudge notification was created',
  })
  sentAt!: Date;
}
