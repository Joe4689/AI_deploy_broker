import { ApiProperty } from '@nestjs/swagger';
import { Role, Seniority, User } from '@prisma/client';

export class UserResponseDto {
  @ApiProperty({ description: 'User unique identifier' })
  id!: string;

  @ApiProperty({ description: 'User email address' })
  email!: string;

  @ApiProperty({ description: 'Full name' })
  fullName!: string;

  @ApiProperty({
    description: 'Phone number',
    nullable: true,
    required: false,
  })
  phone!: string | null;

  @ApiProperty({ enum: Role, description: 'Role within brokerage' })
  role!: Role;

  @ApiProperty({ enum: Seniority, description: 'Seniority level' })
  seniority!: Seniority;

  @ApiProperty({
    description: 'Assigned team ID',
    nullable: true,
    required: false,
  })
  teamId!: string | null;

  @ApiProperty({ description: 'Brokerage (tenant) ID' })
  brokerageId!: string;

  static fromUser(user: Partial<User>): UserResponseDto {
    return {
      id: user.id!,
      email: user.email!,
      fullName: user.fullName!,
      phone: user.phone ?? null,
      role: user.role!,
      seniority: user.seniority!,
      teamId: user.teamId ?? null,
      brokerageId: user.brokerageId!,
    };
  }
}
