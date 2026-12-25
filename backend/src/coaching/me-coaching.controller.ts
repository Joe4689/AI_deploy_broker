import {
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
import { CoachingService } from './coaching.service';
import { CoachingActionItemDto } from './dto/coaching-action-item.dto';
import { CoachingSessionListResponseDto } from './dto/coaching-session-list-response.dto';
import { CoachingSessionDto } from './dto/coaching-session.dto';
import { GetMeCoachingQueryDto } from './dto/get-me-coaching-query.dto';

@ApiTags('Me Coaching')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('me/coaching')
export class MeCoachingController {
  constructor(private readonly coachingService: CoachingService) {}

  @Get()
  @ApiOperation({
    summary: 'List coaching sessions about the caller, newest first',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingSessionListResponseDto,
    description: 'Paginated coaching sessions for caller',
  })
  async listForMe(
    @Query() query: GetMeCoachingQueryDto,
    @CurrentUser() user: User,
  ): Promise<CoachingSessionListResponseDto> {
    return this.coachingService.listForMe(user, query);
  }

  @Post(':id/acknowledge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Acknowledge a coaching session (coached broker only; idempotent)',
  })
  @ApiParam({ name: 'id', description: 'Coaching session ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingSessionDto,
    description: 'Acknowledged coaching session',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Coaching session not found or caller is not the broker',
  })
  async acknowledgeSession(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<CoachingSessionDto> {
    return this.coachingService.acknowledgeSession(user, id);
  }

  @Post('action-items/:id/done')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Mark an OPEN coaching action item as DONE (coached broker only) and notify team leader',
  })
  @ApiParam({ name: 'id', description: 'Coaching action item ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingActionItemDto,
    description: 'Completed coaching action item',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Action item not found or caller is not the broker',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Action item is not in OPEN status',
  })
  async completeActionItem(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<CoachingActionItemDto> {
    return this.coachingService.completeActionItem(user, id);
  }
}
