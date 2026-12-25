import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
import { CompleteFollowUpDto } from './dto/complete-follow-up.dto';
import { CreateFollowUpDto } from './dto/create-follow-up.dto';
import { AgendaResponseDto, FollowUpDto } from './dto/follow-up.dto';
import { GetAgendaQueryDto } from './dto/get-agenda-query.dto';
import { GetFollowUpsQueryDto } from './dto/get-follow-ups-query.dto';
import { UpdateFollowUpDto } from './dto/update-follow-up.dto';
import { FollowUpsService } from './follow-ups.service';

@ApiTags('Follow-ups')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadFollowUpsController {
  constructor(private readonly followUpsService: FollowUpsService) {}

  @Post(':id/follow-ups')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Schedule a follow-up for a lead (assignee only; max 20 pending)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: FollowUpDto,
    description: 'Scheduled follow-up created successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or exceeded 20 pending follow-ups limit',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller is not assignee',
  })
  async createFollowUp(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CreateFollowUpDto,
    @CurrentUser() user: User,
  ): Promise<FollowUpDto> {
    return this.followUpsService.createFollowUp(id, dto, user);
  }

  @Get(':id/follow-ups')
  @ApiOperation({
    summary:
      'List follow-ups for a lead ordered by dueAt asc (readable by assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [FollowUpDto],
    description: 'List of lead follow-ups',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller unauthorized',
  })
  async getLeadFollowUps(
    @Param('id', ParseCuidPipe) id: string,
    @Query() query: GetFollowUpsQueryDto,
    @CurrentUser() user: User,
  ): Promise<FollowUpDto[]> {
    return this.followUpsService.getLeadFollowUps(id, query, user);
  }
}

@ApiTags('Follow-ups')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('follow-ups')
export class FollowUpsController {
  constructor(private readonly followUpsService: FollowUpsService) {}

  @Get('my')
  @ApiOperation({
    summary:
      "Retrieve caller's agenda of pending follow-ups across assigned leads with Cairo day-bound range filters",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: AgendaResponseDto,
    description: 'Paginated agenda items with decrypted lead contact details',
  })
  async getMyAgenda(
    @Query() query: GetAgendaQueryDto,
    @CurrentUser() user: User,
  ): Promise<AgendaResponseDto> {
    return this.followUpsService.getMyAgenda(query, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Update a pending follow-up (owner and current lead assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Follow-up unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: FollowUpDto,
    description: 'Updated follow-up details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or follow-up is not pending',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Follow-up not found or caller not owner/assignee',
  })
  async updateFollowUp(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: UpdateFollowUpDto,
    @CurrentUser() user: User,
  ): Promise<FollowUpDto> {
    return this.followUpsService.updateFollowUp(id, dto, user);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Mark a pending follow-up as DONE (owner and current lead assignee only; optional note writes activity)',
  })
  @ApiParam({ name: 'id', description: 'Follow-up unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: FollowUpDto,
    description: 'Completed follow-up details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Follow-up is not pending',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Follow-up not found or caller not owner/assignee',
  })
  async completeFollowUp(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CompleteFollowUpDto,
    @CurrentUser() user: User,
  ): Promise<FollowUpDto> {
    return this.followUpsService.completeFollowUp(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cancel a pending follow-up (owner and current lead assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Follow-up unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: FollowUpDto,
    description: 'Cancelled follow-up details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Follow-up is not pending',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Follow-up not found or caller not owner/assignee',
  })
  async cancelFollowUp(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<FollowUpDto> {
    return this.followUpsService.cancelFollowUp(id, user);
  }
}
