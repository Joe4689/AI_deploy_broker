import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../../common/pipes/parse-cuid.pipe';
import { CoachingReviewsService } from './coaching-reviews.service';
import {
  CoachingCandidateDto,
  CoachingReviewCommentDto,
  CoachingReviewDetailDto,
  CoachingReviewDto,
} from './dto/coaching-review.dto';
import { CreateCoachingReviewCommentDto } from './dto/create-coaching-review-comment.dto';
import { CreateCoachingReviewDto } from './dto/create-coaching-review.dto';
import { GetCoachingReviewsQueryDto } from './dto/get-coaching-reviews-query.dto';
import { SaveReviewFeedbackDto } from './dto/save-review-feedback.dto';

@ApiTags('Team Coaching')
@ApiBearerAuth()
@Roles(Role.TEAM_LEADER)
@Controller('team/coaching')
export class CoachingReviewsController {
  constructor(
    private readonly coachingReviewsService: CoachingReviewsService,
  ) {}

  @Get('candidates')
  @ApiOperation({
    summary:
      'List rule-based coaching review candidates for caller’s team (computed on read, max 20)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [CoachingCandidateDto],
    description: 'Coaching review candidates ordered newest first',
  })
  async getCandidates(
    @CurrentUser() user: User,
  ): Promise<CoachingCandidateDto[]> {
    return this.coachingReviewsService.getCandidates(user);
  }

  @Post('reviews')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Open a coaching chat review for a lead owned by an active team member with WhatsApp activity',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: CoachingReviewDto,
    description: 'Coaching review created in TO_REVIEW status',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid payload or lead has no WhatsApp activity',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or not owned by an active team member',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'An open TO_REVIEW review already exists for this lead',
  })
  async createReview(
    @Body() dto: CreateCoachingReviewDto,
    @CurrentUser() user: User,
  ): Promise<CoachingReviewDto> {
    return this.coachingReviewsService.createReview(user, dto);
  }

  @Get('reviews')
  @ApiOperation({
    summary:
      'List coaching chat reviews authored by caller, optionally filtered by status (max 50)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [CoachingReviewDto],
    description: 'Coaching reviews ordered newest first',
  })
  async listReviews(
    @Query() query: GetCoachingReviewsQueryDto,
    @CurrentUser() user: User,
  ): Promise<CoachingReviewDto[]> {
    return this.coachingReviewsService.listReviews(user, query);
  }

  @Get('reviews/:id')
  @ApiOperation({
    summary:
      'Get coaching review detail with lead WhatsApp messages (oldest first, max 200), comments, and feedback',
  })
  @ApiParam({ name: 'id', description: 'Coaching review ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingReviewDetailDto,
    description: 'Coaching review detail',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Coaching review not found',
  })
  async getReviewDetail(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<CoachingReviewDetailDto> {
    return this.coachingReviewsService.getReviewDetail(user, id);
  }

  @Post('reviews/:id/comments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Add a leader-only comment anchored to a WhatsApp activity on an open coaching review',
  })
  @ApiParam({ name: 'id', description: 'Coaching review ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: CoachingReviewCommentDto,
    description: 'Comment created',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid payload or activity is not a WhatsApp activity',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Coaching review or activity on review lead not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Review has already been marked REVIEWED',
  })
  async addComment(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CreateCoachingReviewCommentDto,
    @CurrentUser() user: User,
  ): Promise<CoachingReviewCommentDto> {
    return this.coachingReviewsService.addComment(user, id, dto);
  }

  @Put('reviews/:id/feedback')
  @ApiOperation({
    summary:
      'Save draft feedback (send: false) or send feedback & create coaching session (send: true)',
  })
  @ApiParam({ name: 'id', description: 'Coaching review ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CoachingReviewDto,
    description: 'Updated coaching review',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid feedback payload',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Coaching review not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'Review already REVIEWED or broker is no longer an active member of caller’s team',
  })
  async saveFeedback(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: SaveReviewFeedbackDto,
    @CurrentUser() user: User,
  ): Promise<CoachingReviewDto> {
    return this.coachingReviewsService.saveFeedback(user, id, dto);
  }
}
