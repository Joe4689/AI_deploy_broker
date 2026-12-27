import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ClsModule } from 'nestjs-cls';
import { ActivitiesModule } from './activities/activities.module';
import { ScoringModule } from './scoring/scoring.module';
import { AiFeedbackModule } from './ai-feedback/ai-feedback.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { validate } from './config/env.validation';
import { CryptoModule } from './crypto/crypto.module';
import { FollowUpsModule } from './follow-ups/follow-ups.module';
import { HealthModule } from './health/health.module';
import { LeadsModule } from './leads/leads.module';
import { M1Module } from './m1/m1.module';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.module';
import { SiteVisitsModule } from './site-visits/site-visits.module';
import { OffersModule } from './offers/offers.module';
import { StorageModule } from './storage/storage.module';
import { DealsModule } from './deals/deals.module';
import { MeModule } from './me/me.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { NotificationsModule } from './notifications/notifications.module';
import { CoachingModule } from './coaching/coaching.module';
import { TeamModule } from './team/team.module';
import { UsersModule } from './users/users.module';
import { LiveModule } from './live/live.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000,
        limit: 100,
      },
    ]),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
      },
    }),
    CryptoModule,
    PrismaModule,
    UsersModule,
    AuthModule,
    HealthModule,
    LeadsModule,
    ActivitiesModule,
    M1Module,
    ScoringModule,
    LiveModule,
    WhatsappModule,
    FollowUpsModule,
    PropertiesModule,
    SiteVisitsModule,
    OffersModule,
    StorageModule,
    DealsModule,
    MeModule,
    DashboardModule,
    NotificationsModule,
    TeamModule,
    CoachingModule,
    AiFeedbackModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
