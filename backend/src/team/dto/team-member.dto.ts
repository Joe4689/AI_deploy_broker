import { ApiProperty } from '@nestjs/swagger';
import { Seniority } from '@prisma/client';

export class TeamMemberDto {
  @ApiProperty({ description: 'Team member user ID' })
  id!: string;

  @ApiProperty({ description: 'Full name' })
  fullName!: string;

  @ApiProperty({ enum: Seniority, description: 'Broker seniority level' })
  seniority!: Seniority;

  @ApiProperty({ description: 'Whether the user account is active' })
  isActive!: boolean;

  @ApiProperty({
    description: 'Count of open (non-WON, non-LOST) leads assigned to member',
  })
  activeLeads!: number;

  @ApiProperty({
    description: 'Count of pending overdue follow-ups assigned to member',
  })
  overdueFollowUps!: number;
}
