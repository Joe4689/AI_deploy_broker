import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { OfferMapper } from './mappers/offer.mapper';
import {
  LeadOffersController,
  OffersController,
} from './offers.controller';
import { OffersService } from './offers.service';

@Module({
  imports: [PrismaModule, LeadsModule],
  controllers: [LeadOffersController, OffersController],
  providers: [OffersService, OfferMapper],
  exports: [OffersService, OfferMapper],
})
export class OffersModule {}
