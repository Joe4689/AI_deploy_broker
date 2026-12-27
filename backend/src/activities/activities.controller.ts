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
import { ActivitiesService } from './activities.service';
import {
  ActivityDto,
  CreateActivityResponseDto,
  TimelineResponseDto,
} from './dto/activity.dto';
import { CreateActivityDto } from './dto/create-activity.dto';
import { GetTimelineQueryDto } from './dto/get-timeline-query.dto';

@ApiTags('Activities')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Post(':id/activities')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Record an interaction (call, WhatsApp, note) on a lead (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: CreateActivityResponseDto,
    description: 'Activity recorded successfully with updated lead summary',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or invalid follow-up to complete',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller is not assignee',
  })
  async createActivity(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CreateActivityDto,
    @CurrentUser() user: User,
  ): Promise<CreateActivityResponseDto> {
    return this.activitiesService.createActivity(id, dto, user);
  }

  @Post(':id/activities/:activityId/undo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Undo a note, so it no longer moves the score (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiParam({ name: 'activityId', description: 'Note identifier (CUID)' })
  @ApiResponse({ status: HttpStatus.OK, type: ActivityDto })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Note not found or caller is not assignee',
  })
  async undoNote(
    @Param('id', ParseCuidPipe) id: string,
    @Param('activityId', ParseCuidPipe) activityId: string,
    @CurrentUser() user: User,
  ): Promise<ActivityDto> {
    return this.activitiesService.undoNote(id, activityId, user);
  }

  @Get(':id/timeline')
  @ApiOperation({
    summary:
      'Retrieve lead activity timeline with cursor pagination (readable by assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: TimelineResponseDto,
    description: 'Paginated activity timeline items',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid pagination cursor or parameters',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller unauthorized',
  })
  async getTimeline(
    @Param('id', ParseCuidPipe) id: string,
    @Query() query: GetTimelineQueryDto,
    @CurrentUser() user: User,
  ): Promise<TimelineResponseDto> {
    return this.activitiesService.getTimeline(id, query, user);
  }
}
