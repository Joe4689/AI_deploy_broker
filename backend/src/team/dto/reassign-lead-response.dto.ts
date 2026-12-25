import { ApiProperty } from '@nestjs/swagger';
import { AssignedToUserDto } from '../../leads/dto/assigned-to-user.dto';

export class ReassignLeadResponseDto {
  @ApiProperty({ description: 'Reassigned lead unique identifier (CUID)' })
  leadId!: string;

  @ApiProperty({
    type: () => AssignedToUserDto,
    description: 'Previous lead assignee',
  })
  fromUser!: AssignedToUserDto;

  @ApiProperty({
    type: () => AssignedToUserDto,
    description: 'New lead assignee',
  })
  toUser!: AssignedToUserDto;

  @ApiProperty({
    type: Date,
    description: 'Timestamp when lead ownership was transferred',
  })
  assignedAt!: Date;
}
