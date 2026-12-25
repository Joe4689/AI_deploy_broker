import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardResponseDto } from './dto/dashboard-response.dto';
import { TeamDashboardResponseDto } from './dto/team-dashboard-response.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('me')
  @ApiOperation({
    summary:
      "Get the calling broker's performance metrics and pipeline snapshot",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: DashboardResponseDto,
    description: 'Broker dashboard statistics for the specified period',
  })
  async getMyDashboard(
    @CurrentUser() user: User,
    @Query() query: DashboardQueryDto,
  ): Promise<DashboardResponseDto> {
    return this.dashboardService.getBrokerDashboard(user.id, query.period);
  }

  @Get('team')
  @Roles(Role.TEAM_LEADER)
  @ApiOperation({
    summary:
      "Get the calling team leader's team totals and per-member performance breakdown",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamDashboardResponseDto,
    description: 'Team dashboard statistics for the specified period',
  })
  async getTeamDashboard(
    @CurrentUser() user: User,
    @Query() query: DashboardQueryDto,
  ): Promise<TeamDashboardResponseDto> {
    return this.dashboardService.getTeamDashboard(user.id, query.period);
  }
}
