import { ApiProperty } from '@nestjs/swagger';

export class AssignedToUserDto {
  @ApiProperty({ description: 'User unique identifier' })
  id!: string;

  @ApiProperty({ description: 'Full name' })
  fullName!: string;
}
