import { ApiProperty } from '@nestjs/swagger';

export class AiFeedbackResponseDto {
  @ApiProperty({ description: 'Created AI feedback record ID (CUID)' })
  id!: string;
}
