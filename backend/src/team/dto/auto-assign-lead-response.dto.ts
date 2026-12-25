import { ApiProperty } from '@nestjs/swagger';
import { AssignedToUserDto } from '../../leads/dto/assigned-to-user.dto';

export class AutoAssignLeadResponseDto {
  @ApiProperty({ description: 'Reassigned lead unique identifier (CUID)' })
  leadId!: string;

  @ApiProperty({
    type: () => AssignedToUserDto,
    description: 'Agent selected by round-robin rotation',
  })
  assignedTo!: AssignedToUserDto;

  @ApiProperty({
    description: 'True when the selected agent is outside the caller’s team',
    example: false,
  })
  leftTeam!: boolean;
}
