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
import { ParseUserIdPipe } from '../common/pipes/parse-user-id.pipe';
import { CoachingService } from './coaching.service';
import { CoachingActionItemDto } from './dto/coaching-action-item.dto';
import { CoachingSessionListResponseDto } from './dto/coaching-session-list-response.dto';
import { CoachingSessionDto } from './dto/coaching-session.dto';
import { CreateCoachingSessionDto } from './dto/create-coaching-session.dto';
import { GetTeamCoachingQueryDto } from './dto/get-team-coaching-query.dto';

@ApiTags('Team Coaching')
@ApiBearerAuth()
@Roles(Role.TEAM_LEADER)
@Controller('team')
export class TeamCoachingController {
  constructor(private readonly coachingService: CoachingService) {}

  @Post('members/:brokerId/coaching')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Record a coaching session with optional action items for an active team member',
  })
  @ApiParam({ name: 'brokerId', description: 'Coached broker user ID' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: CoachingSessionDto,
    description: 'Coaching session created successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid payload or action item dueAt not in the future',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Broker is not an active member of caller’s team (or is caller), or leadId not readable',
  })
  async createSession(
    @Param('brokerId', ParseUserIdPipe) brokerId: string,
    @Body() dto: CreateCoachingSessionDto,
    @CurrentUser() user: User,
  ): Promise<CoachingSessionDto> {
    return this.coachingService.createSession(user, brokerId, dto);
  }

  @Get('members/:brokerId/coaching')
  @ApiOperation({
    summary:
      'List coaching sessions authored by caller for a broker, newest first',
  })
  @ApiParam({ name: 'brokerId', description: 'Broker user ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingSessionListResponseDto,
    description: 'Paginated coaching sessions authored by caller for broker',
  })
  async listForTeamMember(
    @Param('brokerId', ParseUserIdPipe) brokerId: string,
    @Query() query: GetTeamCoachingQueryDto,
    @CurrentUser() user: User,
  ): Promise<CoachingSessionListResponseDto> {
    return this.coachingService.listForTeamMember(user, brokerId, query);
  }

  @Patch('coaching/action-items/:id/cancel')
  @ApiOperation({
    summary: 'Cancel an OPEN coaching action item authored by caller',
  })
  @ApiParam({ name: 'id', description: 'Coaching action item ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingActionItemDto,
    description: 'Cancelled action item',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Action item not found or caller is not the session author',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Action item is not in OPEN status',
  })
  async cancelActionItem(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<CoachingActionItemDto> {
    return this.coachingService.cancelActionItem(user, id);
  }
}
