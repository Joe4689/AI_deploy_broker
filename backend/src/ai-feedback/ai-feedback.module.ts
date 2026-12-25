import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AiFeedbackController } from './ai-feedback.controller';
import { AiFeedbackService } from './ai-feedback.service';

@Module({
  imports: [PrismaModule, LeadsModule],
  controllers: [AiFeedbackController],
  providers: [AiFeedbackService],
})
export class AiFeedbackModule {}
