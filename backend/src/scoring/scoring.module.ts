import { Module } from '@nestjs/common';
import { M1Module } from '../m1/m1.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TeamModule } from '../team/team.module';
import { LeadScoresService } from './lead-scores.service';
import { ScoringRulesController } from './scoring-rules.controller';
import { ScoringRulesService } from './scoring-rules.service';
import { ScoringRunsController } from './scoring-runs.controller';
import { ScoringRunsService } from './scoring-runs.service';

@Module({
  imports: [PrismaModule, M1Module, TeamModule],
  controllers: [ScoringRunsController, ScoringRulesController],
  providers: [ScoringRunsService, LeadScoresService, ScoringRulesService],
})
export class ScoringModule {}
