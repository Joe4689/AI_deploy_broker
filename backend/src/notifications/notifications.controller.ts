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
import { GetNotificationsQueryDto } from './dto/get-notifications-query.dto';
import { NotificationDto } from './dto/notification.dto';
import { NotificationsListResponseDto } from './dto/notifications-list-response.dto';
import { ReadAllResponseDto } from './dto/read-all-response.dto';
import { UnreadCountResponseDto } from './dto/unread-count-response.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('my')
  @ApiOperation({
    summary:
      "Get caller's notifications feed with cursor pagination (newest first)",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: NotificationsListResponseDto,
    description: 'Paginated list of notifications and next cursor',
  })
  async getMyNotifications(
    @CurrentUser() user: User,
    @Query() query: GetNotificationsQueryDto,
  ): Promise<NotificationsListResponseDto> {
    return this.notificationsService.getMyNotifications(user.id, query);
  }

  @Get('my/unread-count')
  @ApiOperation({
    summary: "Get count of caller's unread notifications",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: UnreadCountResponseDto,
    description: 'Unread notifications count',
  })
  async getUnreadCount(
    @CurrentUser() user: User,
  ): Promise<UnreadCountResponseDto> {
    return this.notificationsService.getUnreadCount(user.id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark all caller's unread notifications as read",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ReadAllResponseDto,
    description: 'Count of notifications updated to read',
  })
  async markAllAsRead(@CurrentUser() user: User): Promise<ReadAllResponseDto> {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark a single notification as read (caller own only; idempotent)',
  })
  @ApiParam({
    name: 'id',
    description: 'Notification unique identifier (CUID)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: NotificationDto,
    description: 'Updated notification details',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Notification not found or caller is not the owner',
  })
  async markAsRead(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<NotificationDto> {
    return this.notificationsService.markAsRead(id, user.id);
  }
}
