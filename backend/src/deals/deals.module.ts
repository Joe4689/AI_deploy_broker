import { Module } from '@nestjs/common';
import { LeadAccessService } from '../leads/leads.access.service';
import { StorageModule } from '../storage/storage.module';
import { DealsAccessService } from './deals.access.service';
import { DealsController, LeadDealsController } from './deals.controller';
import { DealsService } from './deals.service';
import { ContractDocumentMapper } from './mappers/contract-document.mapper';
import { DealMapper } from './mappers/deal.mapper';

@Module({
  imports: [StorageModule],
  controllers: [LeadDealsController, DealsController],
  providers: [
    DealsService,
    DealsAccessService,
    LeadAccessService,
    DealMapper,
    ContractDocumentMapper,
  ],
  exports: [DealsService],
})
export class DealsModule {}
