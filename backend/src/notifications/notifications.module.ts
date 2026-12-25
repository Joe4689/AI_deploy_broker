import { Module } from '@nestjs/common';
import { NotificationMapper } from './mappers/notification.mapper';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { ReminderScheduler } from './reminder.scheduler';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationMapper, ReminderScheduler],
  exports: [NotificationsService],
})
export class NotificationsModule {}
