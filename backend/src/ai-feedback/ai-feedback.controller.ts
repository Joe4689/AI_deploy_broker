import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  refs,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AiFeedbackBodyPipe } from './ai-feedback-body.pipe';
import { AiFeedbackService } from './ai-feedback.service';
import {
  AiFeedbackResponseDto,
  type CreateAiFeedbackDto,
  IntentFeedbackDto,
  ProfileUpdateFeedbackDto,
  ReactionFeedbackDto,
  ScoreFeedbackDto,
  SlotFeedbackDto,
  SuggestionFeedbackDto,
} from './dto';

@ApiTags('AI Feedback')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('ai-feedback')
export class AiFeedbackController {
  constructor(private readonly aiFeedbackService: AiFeedbackService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiExtraModels(
    IntentFeedbackDto,
    ProfileUpdateFeedbackDto,
    SlotFeedbackDto,
    ScoreFeedbackDto,
    SuggestionFeedbackDto,
    ReactionFeedbackDto,
  )
  @ApiOperation({
    summary:
      'Store broker or team-leader feedback on AI results without altering lead or analysis records',
  })
  @ApiBody({
    schema: {
      oneOf: refs(
        IntentFeedbackDto,
        ProfileUpdateFeedbackDto,
        SlotFeedbackDto,
        ScoreFeedbackDto,
        SuggestionFeedbackDto,
        ReactionFeedbackDto,
      ),
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: AiFeedbackResponseDto,
    description: 'Feedback stored',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid target/payload or activity is not an INBOUND WHATSAPP activity',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead, activity, or property not found or caller unauthorized',
  })
  async create(
    @Body(AiFeedbackBodyPipe) dto: CreateAiFeedbackDto,
    @CurrentUser() user: User,
  ): Promise<AiFeedbackResponseDto> {
    return this.aiFeedbackService.create(dto, user);
  }
}
