import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PropertyMapper } from './mappers/property.mapper';
import {
  LeadPropertiesController,
  PropertiesController,
  PropertyOptionsController,
} from './properties.controller';
import { PropertiesService } from './properties.service';

@Module({
  imports: [PrismaModule, CryptoModule, LeadsModule],
  controllers: [
    PropertiesController,
    LeadPropertiesController,
    PropertyOptionsController,
  ],
  providers: [PropertiesService, PropertyMapper],
  exports: [PropertiesService, PropertyMapper],
})
export class PropertiesModule {}
