import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AssignedToUserDto } from './assigned-to-user.dto';
import { ChatDetailDto } from './chat-detail.dto';
import { LeadListItemDto } from './lead-list-item.dto';

export class LeadDetailDto extends LeadListItemDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Decrypted email address',
  })
  email!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Internal notes regarding lead',
  })
  notes!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Reason recorded when lead was lost',
  })
  lostReason!: string | null;

  @ApiProperty({ description: 'Last update timestamp (ISO 8601)' })
  updatedAt!: Date;

  @ApiPropertyOptional({
    type: AssignedToUserDto,
    nullable: true,
    description: 'Broker to whom lead is assigned',
  })
  assignedTo!: AssignedToUserDto | null;

  @ApiPropertyOptional({
    type: () => [ChatDetailDto],
    description:
      'What the client said in WhatsApp messages that were read. Only in GET /leads/:id',
  })
  chatDetails?: ChatDetailDto[];
}
