import { ApiProperty } from '@nestjs/swagger';

export class NotificationLeadDto {
  @ApiProperty({ description: 'Lead ID', example: 'clh1cairo0001000000000001' })
  id!: string;

  @ApiProperty({ description: 'Lead full name', example: 'Ahmed Hassan' })
  fullName!: string;
}
