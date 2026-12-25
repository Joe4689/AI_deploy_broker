import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { SiteVisitMapper } from './mappers/site-visit.mapper';
import {
  LeadSiteVisitsController,
  SiteVisitsController,
} from './site-visits.controller';
import { SiteVisitsService } from './site-visits.service';

@Module({
  imports: [PrismaModule, LeadsModule, CryptoModule],
  controllers: [LeadSiteVisitsController, SiteVisitsController],
  providers: [SiteVisitsService, SiteVisitMapper],
  exports: [SiteVisitsService, SiteVisitMapper],
})
export class SiteVisitsModule {}
