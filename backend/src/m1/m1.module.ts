import { Module } from '@nestjs/common';
import { AiCostsModule } from '../ai-costs/ai-costs.module';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AiSuggestionsController } from './ai-suggestions.controller';
import { AiSuggestionsService } from './ai-suggestions.service';
import { M1Client } from './m1.client';
import { MessageAnalysisService } from './message-analysis.service';

@Module({
  imports: [PrismaModule, LeadsModule, AiCostsModule],
  controllers: [AiSuggestionsController],
  providers: [M1Client, MessageAnalysisService, AiSuggestionsService],
  exports: [M1Client, MessageAnalysisService, AiSuggestionsService],
})
export class M1Module {}
