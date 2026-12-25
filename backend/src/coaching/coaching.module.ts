import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TeamModule } from '../team/team.module';
import { CoachingService } from './coaching.service';
import { CoachingMapper } from './mappers/coaching.mapper';
import { MeCoachingController } from './me-coaching.controller';
import { OneOnOnesController } from './one-on-ones/one-on-ones.controller';
import { OneOnOnesService } from './one-on-ones/one-on-ones.service';
import { CoachingReviewsController } from './reviews/coaching-reviews.controller';
import { CoachingReviewsService } from './reviews/coaching-reviews.service';
import { TeamCoachingController } from './team-coaching.controller';

@Module({
  imports: [PrismaModule, TeamModule, LeadsModule, NotificationsModule],
  controllers: [
    TeamCoachingController,
    MeCoachingController,
    OneOnOnesController,
    CoachingReviewsController,
  ],
  providers: [
    CoachingService,
    CoachingMapper,
    OneOnOnesService,
    CoachingReviewsService,
  ],
})
export class CoachingModule {}
