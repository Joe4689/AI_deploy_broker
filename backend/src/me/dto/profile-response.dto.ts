import { ApiProperty } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { UserResponseDto } from '../../users/dto/user-response.dto';

export class ProfileTeamDto {
  @ApiProperty({ description: 'Team unique identifier' })
  id!: string;

  @ApiProperty({ description: 'Team name' })
  name!: string;
}

export class ProfileResponseDto extends UserResponseDto {
  @ApiProperty({
    type: ProfileTeamDto,
    nullable: true,
    description: 'Assigned team details',
  })
  team!: ProfileTeamDto | null;

  static fromUserWithTeam(
    user: Partial<User> & {
      team?: { id: string; name: string } | null;
      ledTeam?: { id: string; name: string } | null;
    },
  ): ProfileResponseDto {
    const teamObj = user.team ?? user.ledTeam ?? null;
    return {
      id: user.id!,
      email: user.email!,
      fullName: user.fullName!,
      phone: user.phone ?? null,
      role: user.role!,
      seniority: user.seniority!,
      teamId: user.teamId ?? null,
      brokerageId: user.brokerageId!,
      team: teamObj ? { id: teamObj.id, name: teamObj.name } : null,
    };
  }
}
