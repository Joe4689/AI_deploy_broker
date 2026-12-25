import { ApiProperty } from '@nestjs/swagger';

export class ReadAllResponseDto {
  @ApiProperty({
    description: 'Number of unread notifications marked as read',
    example: 5,
  })
  updated!: number;
}
