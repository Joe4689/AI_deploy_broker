import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  FollowUpsController,
  LeadFollowUpsController,
} from './follow-ups.controller';
import { FollowUpsService } from './follow-ups.service';
import { FollowUpMapper } from './mappers/follow-up.mapper';

@Module({
  imports: [PrismaModule, LeadsModule, CryptoModule],
  controllers: [LeadFollowUpsController, FollowUpsController],
  providers: [FollowUpsService, FollowUpMapper],
  exports: [FollowUpsService, FollowUpMapper],
})
export class FollowUpsModule {}
