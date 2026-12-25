import { Body, Controller, Get, HttpStatus, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { SaveTeamTargetsDto } from './dto/save-team-targets.dto';
import { TeamTargetsResponseDto } from './dto/team-targets-response.dto';
import { TeamTargetsService } from './team-targets.service';

@ApiTags('Team')
@ApiBearerAuth()
@Roles(Role.TEAM_LEADER)
@Controller('team/targets')
export class TeamTargetsController {
  constructor(private readonly teamTargetsService: TeamTargetsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Retrieve current-quarter team target, member split, closed deals, and projected finish',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamTargetsResponseDto,
    description: 'Current-quarter team targets and per-member progress',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No team target set for the current quarter (code: NO_TEAM_TARGET)',
  })
  async getTargets(
    @CurrentUser() user: User,
  ): Promise<TeamTargetsResponseDto> {
    return this.teamTargetsService.getTargets(user);
  }

  @Put()
  @ApiOperation({
    summary:
      'Save current-quarter deal target split across active team members',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamTargetsResponseDto,
    description: 'Target split saved and updated targets view returned',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid payload, missing/inactive member, or split sum mismatch (code: SPLIT_MISMATCH)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'No team target set for the current quarter (NO_TEAM_TARGET) or foreign user ID',
  })
  async saveTargets(
    @Body() dto: SaveTeamTargetsDto,
    @CurrentUser() user: User,
  ): Promise<TeamTargetsResponseDto> {
    return this.teamTargetsService.saveTargets(user, dto);
  }
}
