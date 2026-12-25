import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { M1Module } from '../m1/m1.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';
import { ActivityMapper } from './mappers/activity.mapper';

@Module({
  imports: [PrismaModule, LeadsModule, M1Module],
  controllers: [ActivitiesController],
  providers: [ActivitiesService, ActivityMapper],
  exports: [ActivitiesService, ActivityMapper],
})
export class ActivitiesModule {}
