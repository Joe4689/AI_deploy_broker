import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { M1Module } from '../m1/m1.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';
import { ConversationsController } from './conversations.controller';
import { ActivityMapper } from './mappers/activity.mapper';

@Module({
  imports: [PrismaModule, CryptoModule, LeadsModule, M1Module],
  controllers: [ActivitiesController, ConversationsController],
  providers: [ActivitiesService, ActivityMapper],
  exports: [ActivitiesService, ActivityMapper],
})
export class ActivitiesModule {}
