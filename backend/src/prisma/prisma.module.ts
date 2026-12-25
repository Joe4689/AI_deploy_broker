import { Global, Module } from '@nestjs/common';
import { BrokeragesDirectory } from './brokerages-directory.service';
import { PrismaService } from './prisma.service';
import { SystemPrismaService } from './system-prisma.service';

@Global()
@Module({
  providers: [PrismaService, SystemPrismaService, BrokeragesDirectory],
  exports: [PrismaService, SystemPrismaService, BrokeragesDirectory],
})
export class PrismaModule {}
