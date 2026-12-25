import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { PrismaModule } from '../prisma/prisma.module';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { LeadAccessService } from './leads.access.service';
import { LeadMapper } from './mappers/lead.mapper';

@Module({
  imports: [PrismaModule, CryptoModule],
  controllers: [LeadsController],
  providers: [LeadsService, LeadAccessService, LeadMapper],
  exports: [LeadsService, LeadAccessService, LeadMapper],
})
export class LeadsModule {}
