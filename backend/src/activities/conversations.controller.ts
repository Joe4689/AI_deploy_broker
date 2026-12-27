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
import { ActivitiesService } from './activities.service';
import {
  ConversationDto,
  GetConversationsQueryDto,
} from './dto/conversation.dto';

@ApiTags('Activities')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Get()
  @ApiOperation({
    summary:
      "The WhatsApp chats of the caller's open leads, each with its last message, newest first (50 at most)",
  })
  @ApiResponse({ status: HttpStatus.OK, type: [ConversationDto] })
  async list(
    @Query() { search }: GetConversationsQueryDto,
    @CurrentUser() user: User,
  ): Promise<ConversationDto[]> {
    return this.activitiesService.listConversations(user, search);
  }
}
