import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { LeadRotationService } from './rotation/lead-rotation.service';
import { RotationScheduler } from './rotation/rotation.scheduler';
import { BrokerSuggestionsService } from './suggestions/broker-suggestions.service';
import { TeamTargetsController } from './targets/team-targets.controller';
import { TeamTargetsService } from './targets/team-targets.service';
import { TeamAccessService } from './team-access.service';
import { TeamController } from './team.controller';
import { TeamReadsService } from './team-reads.service';
import { TeamService } from './team.service';

@Module({
  imports: [PrismaModule, CryptoModule, LeadsModule, NotificationsModule],
  controllers: [TeamController, TeamTargetsController],
  providers: [
    TeamService,
    TeamReadsService,
    TeamAccessService,
    TeamTargetsService,
    BrokerSuggestionsService,
    LeadRotationService,
    RotationScheduler,
  ],
  exports: [TeamAccessService, LeadRotationService],
})
export class TeamModule {}
