import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ActivitiesModule } from '../activities/activities.module';
import { CryptoModule } from '../crypto/crypto.module';
import { LeadsModule } from '../leads/leads.module';
import { LiveModule } from '../live/live.module';
import { M1Module } from '../m1/m1.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ScoringModule } from '../scoring/scoring.module';
import { BaileysProvider } from './providers/baileys.provider';
import { SimulatedProvider } from './providers/simulated.provider';
import { WhatsappProvider } from './providers/whatsapp-provider';
import { NoTranscriber, Transcriber } from './voice/transcriber';
import { VoiceNotesService } from './voice/voice-notes.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappInboxService } from './whatsapp-inbox.service';
import { WhatsappController } from './whatsapp.controller';

@Module({
  imports: [
    PrismaModule,
    CryptoModule,
    LeadsModule,
    ActivitiesModule,
    M1Module,
    ScoringModule,
    LiveModule,
  ],
  controllers: [WhatsappController],
  providers: [
    {
      // Undefined when WhatsApp is off
      provide: WhatsappProvider,
      inject: [ConfigService],
      useFactory: (config: ConfigService): WhatsappProvider | undefined => {
        switch (config.get<string>('WHATSAPP_PROVIDER')) {
          case 'baileys':
            return new BaileysProvider(
              config.get<string>('WHATSAPP_SESSION_DIR', '.whatsapp'),
            );
          case 'simulated':
            return new SimulatedProvider();
          default:
            return undefined;
        }
      },
    },
    // The transcription module goes here, in place of NoTranscriber
    { provide: Transcriber, useClass: NoTranscriber },
    VoiceNotesService,
    WhatsappInboxService,
    WhatsappConnectionsService,
  ],
})
export class WhatsappModule {}
