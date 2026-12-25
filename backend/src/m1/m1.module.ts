import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AiSuggestionsController } from './ai-suggestions.controller';
import { AiSuggestionsService } from './ai-suggestions.service';
import { M1Client } from './m1.client';
import { M1RetryScheduler } from './m1-retry.scheduler';
import { MessageAnalysisService } from './message-analysis.service';

@Module({
  imports: [PrismaModule, LeadsModule],
  controllers: [AiSuggestionsController],
  providers: [
    M1Client,
    MessageAnalysisService,
    M1RetryScheduler,
    AiSuggestionsService,
  ],
  exports: [M1Client, MessageAnalysisService, AiSuggestionsService],
})
export class M1Module {}
