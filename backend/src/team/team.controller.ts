import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { ParseUserIdPipe } from '../common/pipes/parse-user-id.pipe';
import { AutoAssignLeadResponseDto } from './dto/auto-assign-lead-response.dto';
import { GetTeamLeadsQueryDto } from './dto/get-team-leads-query.dto';
import { NudgeMemberResponseDto } from './dto/nudge-member-response.dto';
import { NudgeMemberDto } from './dto/nudge-member.dto';
import { ReassignLeadResponseDto } from './dto/reassign-lead-response.dto';
import { ReassignLeadDto } from './dto/reassign-lead.dto';
import { TeamAttentionItemDto } from './dto/team-attention-item.dto';
import {
  TeamBrokerDetailDto,
  TeamBrokerRowDto,
} from './dto/team-broker.dto';
import { TeamLeadListResponseDto } from './dto/team-lead-list-response.dto';
import { TeamMemberDto } from './dto/team-member.dto';
import { TeamOverviewResponseDto } from './dto/team-overview-response.dto';
import { BrokerSuggestionsService } from './suggestions/broker-suggestions.service';
import { SuggestedBrokerDto } from './suggestions/dto/suggested-broker.dto';
import { TeamReadsService } from './team-reads.service';
import { TeamService } from './team.service';

@ApiTags('Team')
@ApiBearerAuth()
@Roles(Role.TEAM_LEADER)
@Controller('team')
export class TeamController {
  constructor(
    private readonly teamService: TeamService,
    private readonly teamReadsService: TeamReadsService,
    private readonly brokerSuggestionsService: BrokerSuggestionsService,
  ) {}

  @Get('overview')
  @ApiOperation({
    summary:
      'Retrieve team-leader overview metrics, target progress, stale summary, distribution today, and coaching queue',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamOverviewResponseDto,
    description: 'Team overview metrics',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Caller does not lead a team',
  })
  async getOverview(
    @CurrentUser() user: User,
  ): Promise<TeamOverviewResponseDto> {
    return this.teamReadsService.getOverview(user);
  }

  @Get('attention')
  @ApiOperation({
    summary:
      'Retrieve actionable attention items for active team members with latest nudge timestamps',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [TeamAttentionItemDto],
    description: 'Attention items across active team members',
  })
  async getAttention(
    @CurrentUser() user: User,
  ): Promise<TeamAttentionItemDto[]> {
    return this.teamReadsService.getAttention(user);
  }

  @Get('brokers')
  @ApiOperation({
    summary:
      'Retrieve per-member performance, status, week activity, and open pipeline for active team members including leader',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [TeamBrokerRowDto],
    description: 'List of active team members with stats',
  })
  async getBrokers(
    @CurrentUser() user: User,
  ): Promise<TeamBrokerRowDto[]> {
    return this.teamReadsService.getBrokers(user);
  }

  @Get('brokers/:userId')
  @ApiOperation({
    summary:
      'Retrieve detailed stats, team comparison averages, newest 1:1, and latest coaching notes for an active team member',
  })
  @ApiParam({ name: 'userId', description: 'Active team member user ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamBrokerDetailDto,
    description: 'Team member details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid user ID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User is not an active member of caller’s team',
  })
  async getBrokerDetail(
    @Param('userId', ParseUserIdPipe) userId: string,
    @CurrentUser() user: User,
  ): Promise<TeamBrokerDetailDto> {
    return this.teamReadsService.getBrokerDetail(user, userId);
  }

  @Get('members')
  @ApiOperation({
    summary:
      'Retrieve members of the team led by caller with active lead and overdue follow-up counts',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [TeamMemberDto],
    description: 'List of team members including the team leader',
  })
  async getTeamMembers(
    @CurrentUser() user: User,
  ): Promise<TeamMemberDto[]> {
    return this.teamService.getTeamMembers(user);
  }

  @Get('leads')
  @ApiOperation({
    summary:
      'Retrieve paginated leads assigned to members of the caller’s team with filtering and stuck detection',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TeamLeadListResponseDto,
    description: 'Paginated team leads list',
  })
  async getTeamLeads(
    @Query() query: GetTeamLeadsQueryDto,
    @CurrentUser() user: User,
  ): Promise<TeamLeadListResponseDto> {
    return this.teamService.getTeamLeads(query, user);
  }

  @Post('leads/:id/reassign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reassign an open team lead to an active member of the caller’s team',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ReassignLeadResponseDto,
    description: 'Lead ownership reassigned successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid lead ID or request payload',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Lead not found in caller’s team or target user is not an active team member',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'Lead is WON/LOST, already assigned to target user, or modified concurrently',
  })
  async reassignLead(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: ReassignLeadDto,
    @CurrentUser() user: User,
  ): Promise<ReassignLeadResponseDto> {
    return this.teamService.reassignLead(user, id, dto);
  }

  @Post('leads/:id/auto-assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Automatically assign an open team lead to the next eligible agent in brokerage round-robin',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: AutoAssignLeadResponseDto,
    description: 'Lead assigned via round-robin rotation',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid lead ID',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Open lead not found in caller’s team',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'No eligible agent available for automatic assignment',
  })
  async autoAssignLead(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<AutoAssignLeadResponseDto> {
    return this.teamService.autoAssignLead(user, id);
  }

  @Get('leads/:id/suggested-brokers')
  @ApiOperation({
    summary:
      'Retrieve top 3 ranked active team member suggestions for reassigning a team lead',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [SuggestedBrokerDto],
    description: 'Top 3 suggested brokers ordered by fit descending',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid lead ID',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found in caller’s team',
  })
  async getSuggestedBrokers(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<SuggestedBrokerDto[]> {
    return this.brokerSuggestionsService.suggestBrokers(user, id);
  }

  @Post('members/:userId/nudge')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Send an in-app nudge notification to an active team member (max 1 per 10 minutes)',
  })
  @ApiParam({ name: 'userId', description: 'Target active team member user ID' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: NudgeMemberResponseDto,
    description: 'Nudge notification sent',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid user ID or request payload',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Target user is not an active team member or lead is not assigned to them',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Nudge already sent to this member within the last 10 minutes',
  })
  async nudgeMember(
    @Param('userId', ParseUserIdPipe) userId: string,
    @Body() dto: NudgeMemberDto,
    @CurrentUser() user: User,
  ): Promise<NudgeMemberResponseDto> {
    return this.teamService.nudgeMember(user, userId, dto);
  }
}
