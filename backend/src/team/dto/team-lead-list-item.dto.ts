import { ApiProperty } from '@nestjs/swagger';
import { AssignedToUserDto } from '../../leads/dto/assigned-to-user.dto';
import { LeadListItemDto } from '../../leads/dto/lead-list-item.dto';
import type { StuckReason } from '../utils/stuck-lead.util';

export class TeamLeadListItemDto extends LeadListItemDto {
  @ApiProperty({
    type: () => AssignedToUserDto,
    description: 'Current lead assignee',
  })
  assignee!: AssignedToUserDto;

  @ApiProperty({
    type: [String],
    enum: ['OVERDUE_FOLLOW_UP', 'NO_RECENT_ACTIVITY'],
    isArray: true,
    description: 'Reasons this open lead is flagged as stuck',
  })
  stuckReasons!: StuckReason[];
}
