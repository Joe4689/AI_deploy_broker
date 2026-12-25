import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AiCostsController } from './ai-costs.controller';
import { AiCostsService } from './ai-costs.service';

@Module({
  imports: [PrismaModule],
  controllers: [AiCostsController],
  providers: [AiCostsService],
  exports: [AiCostsService],
})
export class AiCostsModule {}
