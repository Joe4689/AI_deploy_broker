import 'dotenv/config';
import {
  ActivityType,
  CallOutcome,
  CampaignPlatform,
  CoachingItemStatus,
  CoachingTopic,
  FinishingType,
  FollowUpStatus,
  FollowUpType,
  LeadPriority,
  LeadStatus,
  NotificationType,
  OfferStatus,
  Prisma,
  PrismaClient,
  PropertyFeedback,
  PropertyType,
  Role,
  Seniority,
  ShareChannel,
  SiteVisitStatus,
  VisitOutcome,
} from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { FieldCryptoService } from '../src/crypto/field-crypto.service';
import { getCairoDayBounds } from '../src/leads/utils/cairo-date.util';
import { recomputeLeadNextFollowUp } from '../src/follow-ups/utils/recompute-next-follow-up.util';
import {
  buildFollowUpDedupeKey,
  buildSiteVisitDedupeKey,
  formatCairoTime,
} from '../src/notifications/utils/dedupe-key.util';
import {
  cairoQuarterStartDate,
  nextCairoQuarterStartDate,
} from '../src/team/targets/quarter.util';

const connectionString =
  process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_ADMIN_URL or DATABASE_URL must be set for seeding');
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const configService = new ConfigService();
const crypto = new FieldCryptoService(configService);

async function main() {
  console.log('Seeding database with multi-tenant data...');

  const seedPassword = process.env.SEED_USER_PASSWORD;
  if (!seedPassword) {
    throw new Error(
      'SEED_USER_PASSWORD environment variable is required to run seed',
    );
  }
  const passwordHash = await bcrypt.hash(seedPassword, 12);

  const now = new Date();
  const { startOfDay, endOfDay } = getCairoDayBounds(now);
  const overdueFollowUp = new Date(
    startOfDay.getTime() - 24 * 3600 * 1000 + 10 * 3600 * 1000,
  ); // yesterday 10:00 Cairo
  const todayFollowUp = new Date(startOfDay.getTime() + 14 * 3600 * 1000); // today 14:00 Cairo
  const futureFollowUp = new Date(endOfDay.getTime() + 48 * 3600 * 1000); // 2 days in future
  // today 04:00 Cairo, but never in the future when the seed runs before 04:00
  const assignedToday = new Date(
    Math.min(startOfDay.getTime() + 4 * 3600 * 1000, now.getTime() - 15 * 60 * 1000),
  );
  const assignedThreeHoursAgo = new Date(now.getTime() - 3 * 3600 * 1000);
  const assignedPast = new Date(startOfDay.getTime() - 5 * 24 * 3600 * 1000); // 5 days ago

  // =========================================================================
  // Brokerage 1: Cairo Prime Properties
  // =========================================================================
  const brokerageCairo = await prisma.brokerage.upsert({
    where: { slug: 'cairo-prime' },
    update: { name: 'Cairo Prime Properties', isActive: true },
    create: {
      id: 'brk-cairo-prime-1',
      name: 'Cairo Prime Properties',
      slug: 'cairo-prime',
      isActive: true,
    },
  });

  // Team Leader
  const cairoLeader = await prisma.user.upsert({
    where: { email: 'leader.cairo@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Tarek Nabil',
      role: Role.TEAM_LEADER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201011110001',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'usr-cairo-leader',
      email: 'leader.cairo@brokeriq.com',
      passwordHash,
      fullName: 'Tarek Nabil',
      phone: '+201011110001',
      role: Role.TEAM_LEADER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageCairo.id,
    },
  });

  // Team
  const cairoTeam = await prisma.team.upsert({
    where: { leaderId: cairoLeader.id },
    update: {
      name: 'Cairo Prime Team',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'team-cairo-prime',
      name: 'Cairo Prime Team',
      leaderId: cairoLeader.id,
      brokerageId: brokerageCairo.id,
    },
  });

  await prisma.user.update({
    where: { id: cairoLeader.id },
    data: { teamId: cairoTeam.id },
  });

  // Brokers
  const cairoBroker1 = await prisma.user.upsert({
    where: { email: 'broker1.cairo@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Amr Hassan',
      role: Role.BROKER,
      seniority: Seniority.MID,
      isActive: true,
      teamId: cairoTeam.id,
      phone: '+201011110002',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'usr-cairo-broker-1',
      email: 'broker1.cairo@brokeriq.com',
      passwordHash,
      fullName: 'Amr Hassan',
      phone: '+201011110002',
      role: Role.BROKER,
      seniority: Seniority.MID,
      isActive: true,
      teamId: cairoTeam.id,
      brokerageId: brokerageCairo.id,
    },
  });

  const cairoBroker2 = await prisma.user.upsert({
    where: { email: 'broker2.cairo@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Salma Mahmoud',
      role: Role.BROKER,
      seniority: Seniority.JUNIOR,
      isActive: true,
      teamId: cairoTeam.id,
      phone: '+201011110003',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'usr-cairo-broker-2',
      email: 'broker2.cairo@brokeriq.com',
      passwordHash,
      fullName: 'Salma Mahmoud',
      phone: '+201011110003',
      role: Role.BROKER,
      seniority: Seniority.JUNIOR,
      isActive: true,
      teamId: cairoTeam.id,
      brokerageId: brokerageCairo.id,
    },
  });

  // Sales Manager
  await prisma.user.upsert({
    where: { email: 'sales.mgr.cairo@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Khaled Mansour',
      role: Role.SALES_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201011110004',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'usr-cairo-sales-mgr',
      email: 'sales.mgr.cairo@brokeriq.com',
      passwordHash,
      fullName: 'Khaled Mansour',
      phone: '+201011110004',
      role: Role.SALES_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageCairo.id,
    },
  });

  // Marketing Manager
  await prisma.user.upsert({
    where: { email: 'mktg.mgr.cairo@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Nour Ibrahim',
      role: Role.MARKETING_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201011110005',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'usr-cairo-mktg-mgr',
      email: 'mktg.mgr.cairo@brokeriq.com',
      passwordHash,
      fullName: 'Nour Ibrahim',
      phone: '+201011110005',
      role: Role.MARKETING_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageCairo.id,
    },
  });

  // Campaign
  const cairoCampaign = await prisma.campaign.upsert({
    where: { id: 'campaign-cairo-luxury-q4' },
    update: {
      name: 'New Cairo Luxury Compounds Q4',
      platform: CampaignPlatform.FACEBOOK,
      externalId: 'meta-camp-cairo-101',
      brokerageId: brokerageCairo.id,
    },
    create: {
      id: 'campaign-cairo-luxury-q4',
      name: 'New Cairo Luxury Compounds Q4',
      platform: CampaignPlatform.FACEBOOK,
      externalId: 'meta-camp-cairo-101',
      brokerageId: brokerageCairo.id,
    },
  });

  // Cairo Leads (all with valid 25-char CUIDs)
  const cairoLeadsRaw = [
    // --- Cairo Broker 1 Leads (6 leads: NEW, CONTACTED, QUALIFIED, PROPERTIES_SENT, NEGOTIATION, LOST) ---
    {
      id: 'clh1cairo0001000000000001',
      fullName: 'Ahmed Zaki',
      rawPhone: '01001112233',
      rawEmail: 'ahmed.zaki@cairoprime.com',
      status: LeadStatus.NEW,
      priority: LeadPriority.HIGH,
      score: 82.5,
      budgetMin: 5000000,
      budgetMax: 8000000,
      preferredAreas: ['New Cairo', 'Mostakbal City'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Interested in ready-to-move 3-bedroom unit',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: overdueFollowUp,
      assignedToId: cairoBroker1.id,
    },
    {
      id: 'clh1cairo0001000000000002',
      fullName: 'Mona El-Sayed',
      rawPhone: '01002223344',
      rawEmail: 'mona.sayed@cairoprime.com',
      status: LeadStatus.CONTACTED,
      priority: LeadPriority.MEDIUM,
      score: 65.0,
      budgetMin: 8000000,
      budgetMax: 12000000,
      preferredAreas: ['Sheikh Zayed'],
      propertyType: PropertyType.DUPLEX,
      notes: 'Called and discussed delivery timelines',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: todayFollowUp,
      assignedToId: cairoBroker1.id,
    },
    {
      id: 'clh1cairo0001000000000003',
      fullName: 'Hassan Mostafa',
      rawPhone: '01003334455',
      rawEmail: 'hassan.m@cairoprime.com',
      status: LeadStatus.QUALIFIED,
      priority: LeadPriority.HIGH,
      score: 91.0,
      budgetMin: 18000000,
      budgetMax: 25000000,
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.VILLA,
      notes: 'Standalone villa with 8-year payment plan',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: futureFollowUp,
      assignedToId: cairoBroker1.id,
    },
    {
      id: 'clh1cairo0001000000000004',
      fullName: 'Yasmine Farouk',
      rawPhone: '01004445566',
      rawEmail: 'yasmine.f@cairoprime.com',
      status: LeadStatus.PROPERTIES_SENT,
      priority: LeadPriority.MEDIUM,
      score: 70.0,
      budgetMin: 9000000,
      budgetMax: 13000000,
      preferredAreas: ['6th of October'],
      propertyType: PropertyType.TOWNHOUSE,
      notes: 'Sent PDF brochures of Badya and Palm Hills',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: cairoBroker1.id,
    },
    {
      id: 'clh1cairo0001000000000005',
      fullName: 'Sherif Radwan',
      rawPhone: '01006667788',
      rawEmail: 'sherif.r@cairoprime.com',
      status: LeadStatus.NEGOTIATION,
      priority: LeadPriority.HIGH,
      score: 95.0,
      budgetMin: 15000000,
      budgetMax: 22000000,
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.PENTHOUSE,
      notes: 'Negotiating discount on lump-sum cash portion',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: cairoBroker1.id,
    },
    {
      id: 'clh1cairo0001000000000006',
      fullName: 'Kareem Fahmy',
      rawPhone: '01007778899',
      rawEmail: 'kareem.f@cairoprime.com',
      status: LeadStatus.LOST,
      priority: LeadPriority.LOW,
      score: 45.0,
      budgetMin: 4000000,
      budgetMax: 6000000,
      preferredAreas: ['Shorouk'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Client decided to postpone purchase',
      lostReason: 'Budget constraints and delayed financing',
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: cairoBroker1.id,
    },

    // --- Cairo Broker 2 Leads ---
    {
      id: 'clh1cairo0001000000000007',
      fullName: 'Omar Abdelrahman',
      rawPhone: '01005556677',
      rawEmail: 'omar.abdel@cairoprime.com',
      status: LeadStatus.SITE_VISIT,
      priority: LeadPriority.HIGH,
      score: 88.0,
      budgetMin: 14000000,
      budgetMax: 20000000,
      preferredAreas: ['New Cairo', 'Shorouk'],
      propertyType: PropertyType.TWIN_HOUSE,
      notes: 'Site visit booked for coming Saturday',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: todayFollowUp,
      assignedToId: cairoBroker2.id,
    },
    {
      id: 'clh1cairo0001000000000008',
      fullName: 'Dina Mansour',
      rawPhone: '01008889900',
      rawEmail: 'dina.m@cairoprime.com',
      status: LeadStatus.WON,
      priority: LeadPriority.HIGH,
      score: 98.0,
      budgetMin: 20000000,
      budgetMax: 30000000,
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.VILLA,
      notes: 'Contracts signed for Mivida villa',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: cairoBroker2.id,
    },
    {
      id: 'clh1cairo0001000000000009',
      fullName: 'Tarek Ezzat',
      rawPhone: '01009990011',
      rawEmail: 'tarek.ezzat@cairoprime.com',
      status: LeadStatus.NEW,
      priority: LeadPriority.MEDIUM,
      score: 60.0,
      budgetMin: 6000000,
      budgetMax: 9000000,
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Inquired from Facebook ad',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: overdueFollowUp,
      assignedToId: cairoBroker2.id,
    },

    // --- Cairo Leader Leads ---
    {
      id: 'clh1cairo0001000000000010',
      fullName: 'Nader Seif',
      rawPhone: '01000001122',
      rawEmail: 'nader.seif@cairoprime.com',
      status: LeadStatus.NEGOTIATION,
      priority: LeadPriority.HIGH,
      score: 93.0,
      budgetMin: 25000000,
      budgetMax: 35000000,
      preferredAreas: ['Katameya Heights'],
      propertyType: PropertyType.VILLA,
      notes: 'High net-worth investor negotiating 2 units',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: futureFollowUp,
      assignedToId: cairoLeader.id,
    },
    // --- Fresh lead old enough (now - 3h) to rotate on first demo run ---
    {
      id: 'clh1cairo0001000000000011',
      fullName: 'Youssef El-Masry',
      rawPhone: '01001234567',
      rawEmail: 'youssef.masry@cairoprime.com',
      status: LeadStatus.NEW,
      priority: LeadPriority.HIGH,
      score: 78.0,
      budgetMin: 7000000,
      budgetMax: 10000000,
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Fresh untouched lead awaiting initial outreach',
      lostReason: null,
      assignedAt: assignedThreeHoursAgo,
      nextFollowUpAt: null,
      assignedToId: cairoBroker1.id,
    },
  ];

  for (const lead of cairoLeadsRaw) {
    const normPhone = crypto.normalizePhone(lead.rawPhone);
    const phoneEncrypted = crypto.encrypt(normPhone);
    const phoneHash = crypto.blindIndex(normPhone);

    const normEmail = lead.rawEmail
      ? crypto.normalizeEmail(lead.rawEmail)
      : null;
    const emailEncrypted = normEmail ? crypto.encrypt(normEmail) : null;
    const emailHash = normEmail ? crypto.blindIndex(normEmail) : null;

    await prisma.lead.upsert({
      where: { id: lead.id },
      update: {
        fullName: lead.fullName,
        phoneEncrypted,
        phoneHash,
        emailEncrypted,
        emailHash,
        status: lead.status,
        priority: lead.priority,
        score: lead.score,
        budgetMin: lead.budgetMin,
        budgetMax: lead.budgetMax,
        preferredAreas: lead.preferredAreas,
        propertyType: lead.propertyType,
        notes: lead.notes,
        lostReason: lead.lostReason,
        assignedAt: lead.assignedAt,
        assignedManually: false,
        nextFollowUpAt: lead.nextFollowUpAt,
        brokerageId: brokerageCairo.id,
        campaignId: cairoCampaign.id,
        assignedToId: lead.assignedToId,
      },
      create: {
        id: lead.id,
        fullName: lead.fullName,
        phoneEncrypted,
        phoneHash,
        emailEncrypted,
        emailHash,
        status: lead.status,
        priority: lead.priority,
        score: lead.score,
        budgetMin: lead.budgetMin,
        budgetMax: lead.budgetMax,
        preferredAreas: lead.preferredAreas,
        propertyType: lead.propertyType,
        notes: lead.notes,
        lostReason: lead.lostReason,
        assignedAt: lead.assignedAt,
        assignedManually: false,
        nextFollowUpAt: lead.nextFollowUpAt,
        brokerageId: brokerageCairo.id,
        campaignId: cairoCampaign.id,
        assignedToId: lead.assignedToId,
      },
    });
  }

  // =========================================================================
  // Brokerage 2: Alexandria Coastal Estates
  // =========================================================================
  const brokerageAlex = await prisma.brokerage.upsert({
    where: { slug: 'alex-estates' },
    update: { name: 'Alexandria Coastal Estates', isActive: true },
    create: {
      id: 'brk-alex-estates-1',
      name: 'Alexandria Coastal Estates',
      slug: 'alex-estates',
      isActive: true,
    },
  });

  // Team Leader
  const alexLeader = await prisma.user.upsert({
    where: { email: 'leader.alex@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Tamer Adel',
      role: Role.TEAM_LEADER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201022220001',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'usr-alex-leader',
      email: 'leader.alex@brokeriq.com',
      passwordHash,
      fullName: 'Tamer Adel',
      phone: '+201022220001',
      role: Role.TEAM_LEADER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageAlex.id,
    },
  });

  // Team
  const alexTeam = await prisma.team.upsert({
    where: { leaderId: alexLeader.id },
    update: {
      name: 'Alex Coastal Team',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'team-alex-coastal',
      name: 'Alex Coastal Team',
      leaderId: alexLeader.id,
      brokerageId: brokerageAlex.id,
    },
  });

  await prisma.user.update({
    where: { id: alexLeader.id },
    data: { teamId: alexTeam.id },
  });

  // Brokers
  const alexBroker1 = await prisma.user.upsert({
    where: { email: 'broker1.alex@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Mahmoud Saeed',
      role: Role.BROKER,
      seniority: Seniority.MID,
      isActive: true,
      teamId: alexTeam.id,
      phone: '+201022220002',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'usr-alex-broker-1',
      email: 'broker1.alex@brokeriq.com',
      passwordHash,
      fullName: 'Mahmoud Saeed',
      phone: '+201022220002',
      role: Role.BROKER,
      seniority: Seniority.MID,
      isActive: true,
      teamId: alexTeam.id,
      brokerageId: brokerageAlex.id,
    },
  });

  const alexBroker2 = await prisma.user.upsert({
    where: { email: 'broker2.alex@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Mariam Youssef',
      role: Role.BROKER,
      seniority: Seniority.JUNIOR,
      isActive: true,
      teamId: alexTeam.id,
      phone: '+201022220003',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'usr-alex-broker-2',
      email: 'broker2.alex@brokeriq.com',
      passwordHash,
      fullName: 'Mariam Youssef',
      phone: '+201022220003',
      role: Role.BROKER,
      seniority: Seniority.JUNIOR,
      isActive: true,
      teamId: alexTeam.id,
      brokerageId: brokerageAlex.id,
    },
  });

  // Sales Manager
  await prisma.user.upsert({
    where: { email: 'sales.mgr.alex@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Hossam Helmy',
      role: Role.SALES_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201022220004',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'usr-alex-sales-mgr',
      email: 'sales.mgr.alex@brokeriq.com',
      passwordHash,
      fullName: 'Hossam Helmy',
      phone: '+201022220004',
      role: Role.SALES_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageAlex.id,
    },
  });

  // Marketing Manager
  await prisma.user.upsert({
    where: { email: 'mktg.mgr.alex@brokeriq.com' },
    update: {
      passwordHash,
      fullName: 'Farida Shaker',
      role: Role.MARKETING_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      phone: '+201022220005',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'usr-alex-mktg-mgr',
      email: 'mktg.mgr.alex@brokeriq.com',
      passwordHash,
      fullName: 'Farida Shaker',
      phone: '+201022220005',
      role: Role.MARKETING_MANAGER,
      seniority: Seniority.SENIOR,
      isActive: true,
      brokerageId: brokerageAlex.id,
    },
  });

  // Campaign
  const alexCampaign = await prisma.campaign.upsert({
    where: { id: 'campaign-alex-seafront-q4' },
    update: {
      name: 'Alexandria Seafront Residences Q4',
      platform: CampaignPlatform.INSTAGRAM,
      externalId: 'meta-camp-alex-202',
      brokerageId: brokerageAlex.id,
    },
    create: {
      id: 'campaign-alex-seafront-q4',
      name: 'Alexandria Seafront Residences Q4',
      platform: CampaignPlatform.INSTAGRAM,
      externalId: 'meta-camp-alex-202',
      brokerageId: brokerageAlex.id,
    },
  });

  // Alex Leads (valid 25-char CUIDs)
  const alexLeadsRaw = [
    {
      id: 'clh1alex00001000000000001',
      fullName: 'Hazem Emam',
      rawPhone: '01111223344',
      rawEmail: 'hazem.emam@alexestates.com',
      status: LeadStatus.NEW,
      priority: LeadPriority.HIGH,
      score: 85.0,
      budgetMin: 7000000,
      budgetMax: 11000000,
      preferredAreas: ['San Stefano', 'Gleem'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Direct sea view 4-bedroom apartment',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: overdueFollowUp,
      assignedToId: alexBroker1.id,
    },
    {
      id: 'clh1alex00001000000000002',
      fullName: 'Rania Alaa',
      rawPhone: '01122334455',
      rawEmail: 'rania.alaa@alexestates.com',
      status: LeadStatus.CONTACTED,
      priority: LeadPriority.MEDIUM,
      score: 68.0,
      budgetMin: 4000000,
      budgetMax: 7000000,
      preferredAreas: ['Sidi Bishr', 'Montazah'],
      propertyType: PropertyType.CHALET,
      notes: 'Vacation chalet near Montazah palace',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: todayFollowUp,
      assignedToId: alexBroker1.id,
    },
    {
      id: 'clh1alex00001000000000003',
      fullName: 'Wael Mansy',
      rawPhone: '01133445566',
      rawEmail: 'wael.m@alexestates.com',
      status: LeadStatus.QUALIFIED,
      priority: LeadPriority.HIGH,
      score: 93.0,
      budgetMin: 16000000,
      budgetMax: 24000000,
      preferredAreas: ['King Mariout'],
      propertyType: PropertyType.VILLA,
      notes: 'Standalone villa with private pool',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: futureFollowUp,
      assignedToId: alexBroker1.id,
    },
    {
      id: 'clh1alex00001000000000004',
      fullName: 'Heba Fawzy',
      rawPhone: '01144556677',
      rawEmail: 'heba.f@alexestates.com',
      status: LeadStatus.PROPERTIES_SENT,
      priority: LeadPriority.MEDIUM,
      score: 72.0,
      budgetMin: 6000000,
      budgetMax: 9000000,
      preferredAreas: ['Roushdy', 'Kafr Abdo'],
      propertyType: PropertyType.APARTMENT,
      notes: 'Heritage district renovated flat',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: alexBroker2.id,
    },
    {
      id: 'clh1alex00001000000000005',
      fullName: 'Ingy Shawky',
      rawPhone: '01166778899',
      rawEmail: 'ingy.s@alexestates.com',
      status: LeadStatus.NEGOTIATION,
      priority: LeadPriority.HIGH,
      score: 96.0,
      budgetMin: 20000000,
      budgetMax: 30000000,
      preferredAreas: ['Four Seasons San Stefano'],
      propertyType: PropertyType.PENTHOUSE,
      notes: 'Negotiating payment plan terms with developer',
      lostReason: null,
      assignedAt: assignedPast,
      nextFollowUpAt: null,
      assignedToId: alexBroker2.id,
    },
    {
      id: 'clh1alex00001000000000006',
      fullName: 'Nader Ghali',
      rawPhone: '01155667788',
      rawEmail: 'nader.ghali@alexestates.com',
      status: LeadStatus.SITE_VISIT,
      priority: LeadPriority.HIGH,
      score: 89.0,
      budgetMin: 12000000,
      budgetMax: 18000000,
      preferredAreas: ['Smouha'],
      propertyType: PropertyType.DUPLEX,
      notes: 'Duplex near sporting club',
      lostReason: null,
      assignedAt: assignedToday,
      nextFollowUpAt: todayFollowUp,
      assignedToId: alexLeader.id,
    },
  ];

  for (const lead of alexLeadsRaw) {
    const normPhone = crypto.normalizePhone(lead.rawPhone);
    const phoneEncrypted = crypto.encrypt(normPhone);
    const phoneHash = crypto.blindIndex(normPhone);

    const normEmail = lead.rawEmail
      ? crypto.normalizeEmail(lead.rawEmail)
      : null;
    const emailEncrypted = normEmail ? crypto.encrypt(normEmail) : null;
    const emailHash = normEmail ? crypto.blindIndex(normEmail) : null;

    await prisma.lead.upsert({
      where: { id: lead.id },
      update: {
        fullName: lead.fullName,
        phoneEncrypted,
        phoneHash,
        emailEncrypted,
        emailHash,
        status: lead.status,
        priority: lead.priority,
        score: lead.score,
        budgetMin: lead.budgetMin,
        budgetMax: lead.budgetMax,
        preferredAreas: lead.preferredAreas,
        propertyType: lead.propertyType,
        notes: lead.notes,
        lostReason: lead.lostReason,
        assignedAt: lead.assignedAt,
        nextFollowUpAt: lead.nextFollowUpAt,
        brokerageId: brokerageAlex.id,
        campaignId: alexCampaign.id,
        assignedToId: lead.assignedToId,
      },
      create: {
        id: lead.id,
        fullName: lead.fullName,
        phoneEncrypted,
        phoneHash,
        emailEncrypted,
        emailHash,
        status: lead.status,
        priority: lead.priority,
        score: lead.score,
        budgetMin: lead.budgetMin,
        budgetMax: lead.budgetMax,
        preferredAreas: lead.preferredAreas,
        propertyType: lead.propertyType,
        notes: lead.notes,
        lostReason: lead.lostReason,
        assignedAt: lead.assignedAt,
        nextFollowUpAt: lead.nextFollowUpAt,
        brokerageId: brokerageAlex.id,
        campaignId: alexCampaign.id,
        assignedToId: lead.assignedToId,
      },
    });
  }

  // =========================================================================
  // Seed Follow-ups (overdue, today, upcoming, done, cancelled)
  // =========================================================================
  const followUpsSeed = [
    // Cairo Broker 1 Leads
    {
      id: 'clh1cairofu00000000000101',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000001',
      userId: cairoBroker1.id,
      type: FollowUpType.CALL,
      dueAt: overdueFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Follow up on 3-bedroom unit availability',
    },
    {
      id: 'clh1cairofu00000000000102',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000002',
      userId: cairoBroker1.id,
      type: FollowUpType.CALL,
      dueAt: todayFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Confirm project delivery dates',
    },
    {
      id: 'clh1cairofu00000000000103',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000002',
      userId: cairoBroker1.id,
      type: FollowUpType.CALL,
      dueAt: new Date(startOfDay.getTime() - 3 * 24 * 3600 * 1000),
      status: FollowUpStatus.DONE,
      completedAt: new Date(startOfDay.getTime() - 3 * 24 * 3600 * 1000),
      note: 'Initial qualification call',
    },
    {
      id: 'clh1cairofu00000000000104',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000003',
      userId: cairoBroker1.id,
      type: FollowUpType.MEETING,
      dueAt: futureFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Client meeting at Palm Hills sales center',
    },
    {
      id: 'clh1cairofu00000000000105',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000004',
      userId: cairoBroker1.id,
      type: FollowUpType.WHATSAPP,
      dueAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
      status: FollowUpStatus.DONE,
      completedAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
      note: 'Send PDF brochures of Badya and Palm Hills',
    },
    {
      id: 'clh1cairofu00000000000106',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000006',
      userId: cairoBroker1.id,
      type: FollowUpType.CALL,
      dueAt: new Date(startOfDay.getTime() - 5 * 24 * 3600 * 1000),
      status: FollowUpStatus.CANCELLED,
      note: 'Postponed indefinitely due to client budget',
    },

    // Cairo Broker 2 Leads
    {
      id: 'clh1cairofu00000000000201',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      userId: cairoBroker2.id,
      type: FollowUpType.MEETING,
      dueAt: todayFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Site visit booked for twin house',
    },
    {
      id: 'clh1cairofu00000000000202',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      userId: cairoBroker2.id,
      type: FollowUpType.CALL,
      dueAt: futureFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Follow up on villa brochure',
    },
    {
      id: 'clh1cairofu00000000000203',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000009',
      userId: cairoBroker2.id,
      type: FollowUpType.CALL,
      dueAt: overdueFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'First contact call attempt',
    },
    {
      id: 'clh1cairofu00000000000204',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000010',
      userId: cairoBroker2.id,
      type: FollowUpType.WHATSAPP,
      dueAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      status: FollowUpStatus.DONE,
      completedAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      note: 'Sent requested units and floor plans',
    },

    // Alex Broker 1 Leads
    {
      id: 'clh1alexfu000000000000101',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000001',
      userId: alexBroker1.id,
      type: FollowUpType.CALL,
      dueAt: overdueFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Overdue follow-up call on chalet inquiry',
    },
    {
      id: 'clh1alexfu000000000000102',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000002',
      userId: alexBroker1.id,
      type: FollowUpType.CALL,
      dueAt: todayFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Today follow-up call on Sea View unit',
    },
    {
      id: 'clh1alexfu000000000000103',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000003',
      userId: alexBroker1.id,
      type: FollowUpType.MEETING,
      dueAt: futureFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Upcoming meeting in King Mariout villa',
    },

    // Alex Broker 2 Leads
    {
      id: 'clh1alexfu000000000000201',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000004',
      userId: alexBroker2.id,
      type: FollowUpType.WHATSAPP,
      dueAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      status: FollowUpStatus.DONE,
      completedAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      note: 'WhatsApp follow-up on Roushdy property',
    },
    {
      id: 'clh1alexfu000000000000202',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000006',
      userId: alexLeader.id,
      type: FollowUpType.CALL,
      dueAt: todayFollowUp,
      status: FollowUpStatus.PENDING,
      note: 'Duplex consultation call',
    },
  ];

  for (const fu of followUpsSeed) {
    await prisma.followUp.upsert({
      where: { id: fu.id },
      update: {
        brokerageId: fu.brokerageId,
        leadId: fu.leadId,
        userId: fu.userId,
        type: fu.type,
        dueAt: fu.dueAt,
        status: fu.status,
        completedAt: fu.completedAt ?? null,
        note: fu.note,
      },
      create: {
        id: fu.id,
        brokerageId: fu.brokerageId,
        leadId: fu.leadId,
        userId: fu.userId,
        type: fu.type,
        dueAt: fu.dueAt,
        status: fu.status,
        completedAt: fu.completedAt ?? null,
        note: fu.note,
      },
    });
  }

  // =========================================================================
  // Seed Activities (Calls, WhatsApp, Notes, Status Changes)
  // =========================================================================
  const activitiesSeed = [
    // Cairo Broker 1 Leads
    {
      id: 'act-cairo-1-1',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000001',
      userId: cairoBroker1.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.NO_ANSWER,
      durationSeconds: 0,
      content: 'Called client, phone rang with no answer',
      occurredAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-1-2',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000002',
      userId: cairoBroker1.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 240,
      content:
        'Called client, discussed Sheikh Zayed duplex specifications and delivery dates',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-1-3',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000002',
      userId: cairoBroker1.id,
      type: ActivityType.STATUS_CHANGE,
      fromStatus: LeadStatus.NEW,
      toStatus: LeadStatus.CONTACTED,
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      content: 'Moved to CONTACTED after initial call',
    },
    {
      id: 'act-cairo-1-4',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000003',
      userId: cairoBroker1.id,
      type: ActivityType.WHATSAPP,
      content: 'Sent WhatsApp brochure for standalone villa in New Cairo',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-1-5',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000004',
      userId: cairoBroker1.id,
      type: ActivityType.NOTE,
      content: 'Client reviewed Badya project and requested comparison table',
      occurredAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-1-6',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      userId: cairoBroker1.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 540,
      content: 'Detailed negotiation on cash discount with sales director',
      occurredAt: new Date(startOfDay.getTime() - 12 * 3600 * 1000),
    },
    {
      id: 'act-cairo-1-7',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000006',
      userId: cairoBroker1.id,
      type: ActivityType.STATUS_CHANGE,
      fromStatus: LeadStatus.CONTACTED,
      toStatus: LeadStatus.LOST,
      content: 'Budget constraints and delayed financing',
      occurredAt: new Date(startOfDay.getTime() - 5 * 24 * 3600 * 1000),
    },

    // Cairo Broker 2 Leads
    {
      id: 'act-cairo-2-1',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      userId: cairoBroker2.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 300,
      content: 'Arranged twin house site visit for Saturday morning',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-2-2',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      userId: cairoBroker2.id,
      type: ActivityType.WHATSAPP,
      content: 'Sent updated villa masterplan and price list',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-cairo-2-3',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000010',
      userId: cairoBroker2.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 180,
      content: 'Initial discovery call about preferred compounds',
      occurredAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
    },

    // Alex Leads
    {
      id: 'act-alex-1-1',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000002',
      userId: alexBroker1.id,
      type: ActivityType.CALL,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 200,
      content: 'North coast chalet consultation',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-alex-1-2',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000003',
      userId: alexBroker1.id,
      type: ActivityType.WHATSAPP,
      content: 'Sent Fouka Bay and Marassi available units',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
    {
      id: 'act-alex-2-1',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000004',
      userId: alexBroker2.id,
      type: ActivityType.NOTE,
      content: 'Client requested heritage flat near San Stefano',
      occurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
    },
  ];

  for (const act of activitiesSeed) {
    await prisma.activity.upsert({
      where: { id: act.id },
      update: {
        brokerageId: act.brokerageId,
        leadId: act.leadId,
        userId: act.userId,
        type: act.type,
        callOutcome: act.callOutcome ?? null,
        durationSeconds: act.durationSeconds ?? null,
        content: act.content ?? null,
        fromStatus: act.fromStatus ?? null,
        toStatus: act.toStatus ?? null,
        occurredAt: act.occurredAt,
      },
      create: {
        id: act.id,
        brokerageId: act.brokerageId,
        leadId: act.leadId,
        userId: act.userId,
        type: act.type,
        callOutcome: act.callOutcome ?? null,
        durationSeconds: act.durationSeconds ?? null,
        content: act.content ?? null,
        fromStatus: act.fromStatus ?? null,
        toStatus: act.toStatus ?? null,
        occurredAt: act.occurredAt,
      },
    });
  }

  // =========================================================================
  // Projects & Properties Seed
  // =========================================================================
  const projectsSeed = [
    // Cairo Prime Projects
    {
      id: 'clh1cairoproj000000000001',
      brokerageId: brokerageCairo.id,
      name: 'Palm Hills New Cairo',
      developerName: 'Palm Hills Developments',
      city: 'Cairo',
      area: 'New Cairo',
      description: 'Prestigious residential compound in the Fifth Settlement, New Cairo',
    },
    {
      id: 'clh1cairoproj000000000002',
      brokerageId: brokerageCairo.id,
      name: 'ZED Towers',
      developerName: 'Ora Developers',
      city: 'Giza',
      area: 'Sheikh Zayed',
      description: 'Iconic high-rise park living in central Sheikh Zayed',
    },
    {
      id: 'clh1cairoproj000000000003',
      brokerageId: brokerageCairo.id,
      name: 'Badya',
      developerName: 'Palm Hills Developments',
      city: 'Giza',
      area: '6th of October',
      description: 'Innovative creative smart city in West Cairo',
    },
    {
      id: 'clh1cairoproj000000000004',
      brokerageId: brokerageCairo.id,
      name: 'Il Bosco',
      developerName: 'Misr Italia',
      city: 'Cairo',
      area: 'New Capital',
      description: 'Ecological master-planned community in New Administrative Capital',
    },
    {
      id: 'clh1cairoproj000000000005',
      brokerageId: brokerageCairo.id,
      name: 'Hacienda Bay',
      developerName: 'Palm Hills Developments',
      city: 'Matrouh',
      area: 'North Coast',
      description: 'Iconic resort community in North Coast Mediterranean shore',
    },
    // Alex Luxury Projects
    {
      id: 'clh1alexproj0000000000001',
      brokerageId: brokerageAlex.id,
      name: 'Fouka Bay',
      developerName: 'Tatweer Misr',
      city: 'Matrouh',
      area: 'North Coast',
      description: 'Crystal lagoons and coastal residences in Ras El Hekma',
    },
    {
      id: 'clh1alexproj0000000000002',
      brokerageId: brokerageAlex.id,
      name: 'Marassi',
      developerName: 'Emaar Misr',
      city: 'Matrouh',
      area: 'North Coast',
      description: 'World-class Mediterranean luxury living in Sidi Abdel Rahman',
    },
    {
      id: 'clh1alexproj0000000000003',
      brokerageId: brokerageAlex.id,
      name: 'San Stefano Grand Plaza',
      developerName: 'Talaat Moustafa Group',
      city: 'Alexandria',
      area: 'San Stefano',
      description: 'Seafront residences with hotel service and direct marina views',
    },
    {
      id: 'clh1alexproj0000000000004',
      brokerageId: brokerageAlex.id,
      name: 'Palm Hills Alexandria',
      developerName: 'Palm Hills Developments',
      city: 'Alexandria',
      area: 'Smouha',
      description: 'First integrated master-planned compound in Alexandria',
    },
  ];

  for (const proj of projectsSeed) {
    await prisma.project.upsert({
      where: { id: proj.id },
      update: {
        brokerageId: proj.brokerageId,
        name: proj.name,
        developerName: proj.developerName,
        city: proj.city,
        area: proj.area,
        description: proj.description,
      },
      create: {
        id: proj.id,
        brokerageId: proj.brokerageId,
        name: proj.name,
        developerName: proj.developerName,
        city: proj.city,
        area: proj.area,
        description: proj.description,
      },
    });
  }

  const propertiesSeed = [
    // --- Cairo Prime Properties (15 units) ---
    {
      id: 'clh1cairoprop000000000001',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000001',
      title: 'Palm Hills 3-Bed Apartment',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 3,
      bathrooms: 2,
      areaSqm: 180,
      priceMin: 6000000,
      priceMax: 7500000,
      downPaymentPercent: 10,
      installmentYears: 8,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2027-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Spacious apartment overlooking central park in Palm Hills New Cairo',
      imageUrls: ['https://images.brokeriq.com/cairo-01-a.jpg', 'https://images.brokeriq.com/cairo-01-b.jpg'],
    },
    {
      id: 'clh1cairoprop000000000002',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000001',
      title: 'Palm Hills Standalone Villa',
      propertyType: PropertyType.VILLA,
      bedrooms: 5,
      bathrooms: 5,
      areaSqm: 350,
      priceMin: 20000000,
      priceMax: 24000000,
      downPaymentPercent: 15,
      installmentYears: 7,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2028-03-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Luxury standalone villa with expansive private garden and pool space',
      imageUrls: ['https://images.brokeriq.com/cairo-02-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000003',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000002',
      title: 'ZED Towers Sky Duplex',
      propertyType: PropertyType.DUPLEX,
      bedrooms: 4,
      bathrooms: 3,
      areaSqm: 240,
      priceMin: 9000000,
      priceMax: 11000000,
      downPaymentPercent: 10,
      installmentYears: 6,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'High-floor duplex with panoramic park views and hotel finishes',
      imageUrls: ['https://images.brokeriq.com/cairo-03-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000004',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000003',
      title: 'Badya Family Townhouse',
      propertyType: PropertyType.TOWNHOUSE,
      bedrooms: 3,
      bathrooms: 3,
      areaSqm: 210,
      priceMin: 7500000,
      priceMax: 9000000,
      downPaymentPercent: 10,
      installmentYears: 8,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2027-09-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Modern family townhouse situated within walking distance of sports club',
      imageUrls: ['https://images.brokeriq.com/cairo-04-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000005',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000004',
      title: 'Il Bosco Green Penthouse',
      propertyType: PropertyType.PENTHOUSE,
      bedrooms: 4,
      bathrooms: 3,
      areaSqm: 280,
      priceMin: 12000000,
      priceMax: 15000000,
      downPaymentPercent: 10,
      installmentYears: 9,
      finishing: FinishingType.CORE_AND_SHELL,
      deliveryDate: new Date('2027-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Rooftop penthouse with private terrace overlooking the Green River',
      imageUrls: ['https://images.brokeriq.com/cairo-05-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000006',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000005',
      title: 'Hacienda Bay Coastal Chalet',
      propertyType: PropertyType.CHALET,
      bedrooms: 2,
      bathrooms: 2,
      areaSqm: 120,
      priceMin: 8000000,
      priceMax: 10000000,
      downPaymentPercent: 15,
      installmentYears: 5,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2025-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Direct lagoon view chalet ready for immediate summer leisure',
      imageUrls: ['https://images.brokeriq.com/cairo-06-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000007',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000001',
      title: 'Palm Hills Garden Apartment',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 2,
      bathrooms: 2,
      areaSqm: 140,
      priceMin: 5500000,
      priceMax: 6500000,
      downPaymentPercent: 10,
      installmentYears: 8,
      finishing: FinishingType.CORE_AND_SHELL,
      deliveryDate: new Date('2028-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Ground floor unit with private 60 sqm landscaped garden',
      imageUrls: ['https://images.brokeriq.com/cairo-07-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000008',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000002',
      title: 'ZED West Parkside Flat',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 3,
      bathrooms: 2,
      areaSqm: 165,
      priceMin: 8500000,
      priceMax: 10500000,
      downPaymentPercent: 10,
      installmentYears: 6,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-09-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Mid-level apartment facing Sheikh Zayed Central Park',
      imageUrls: ['https://images.brokeriq.com/cairo-08-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000009',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000003',
      title: 'Badya Twin House',
      propertyType: PropertyType.TWIN_HOUSE,
      bedrooms: 4,
      bathrooms: 4,
      areaSqm: 275,
      priceMin: 11000000,
      priceMax: 13500000,
      downPaymentPercent: 10,
      installmentYears: 8,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2028-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Twin house with open family layout and rooftop entertainment area',
      imageUrls: ['https://images.brokeriq.com/cairo-09-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000010',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000004',
      title: 'Il Bosco Park Apartment',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 3,
      bathrooms: 2,
      areaSqm: 150,
      priceMin: 4800000,
      priceMax: 6200000,
      downPaymentPercent: 10,
      installmentYears: 9,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2027-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Park view apartment with smart automation and underground parking',
      imageUrls: ['https://images.brokeriq.com/cairo-10-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000011',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000001',
      title: 'Palm Hills Executive Office',
      propertyType: PropertyType.OFFICE,
      bedrooms: null,
      bathrooms: 1,
      areaSqm: 95,
      priceMin: 6500000,
      priceMax: 8000000,
      downPaymentPercent: 15,
      installmentYears: 5,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2025-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Turnkey administrative office within Street 88 commercial park',
      imageUrls: ['https://images.brokeriq.com/cairo-11-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000012',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000002',
      title: 'ZED Commercial Retail Shop',
      propertyType: PropertyType.RETAIL,
      bedrooms: null,
      bathrooms: 1,
      areaSqm: 110,
      priceMin: 14000000,
      priceMax: 18000000,
      downPaymentPercent: 20,
      installmentYears: 5,
      finishing: FinishingType.CORE_AND_SHELL,
      deliveryDate: new Date('2026-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'High-footfall ground-level retail unit facing the main promenade',
      imageUrls: ['https://images.brokeriq.com/cairo-12-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000013',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000005',
      title: 'Hacienda Bay Beach Villa',
      propertyType: PropertyType.VILLA,
      bedrooms: 6,
      bathrooms: 6,
      areaSqm: 450,
      priceMin: 35000000,
      priceMax: 42000000,
      downPaymentPercent: 20,
      installmentYears: 6,
      finishing: FinishingType.FURNISHED,
      deliveryDate: new Date('2026-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Second-row coastal villa with designer furnishing and infinity pool',
      imageUrls: ['https://images.brokeriq.com/cairo-13-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000014',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000003',
      title: 'Badya Studio Apartment (Sold Out)',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 1,
      bathrooms: 1,
      areaSqm: 75,
      priceMin: 2800000,
      priceMax: 3500000,
      downPaymentPercent: 10,
      installmentYears: 8,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2028-06-30T00:00:00.000Z'),
      isAvailable: false,
      description: 'Compact studio unit currently reserved and unavailable for matching',
      imageUrls: ['https://images.brokeriq.com/cairo-14-a.jpg'],
    },
    {
      id: 'clh1cairoprop000000000015',
      brokerageId: brokerageCairo.id,
      projectId: 'clh1cairoproj000000000001',
      title: 'Palm Hills Grand Mansion (Reserved)',
      propertyType: PropertyType.VILLA,
      bedrooms: 7,
      bathrooms: 8,
      areaSqm: 700,
      priceMin: 55000000,
      priceMax: 65000000,
      downPaymentPercent: 15,
      installmentYears: 6,
      finishing: FinishingType.CORE_AND_SHELL,
      deliveryDate: new Date('2027-12-31T00:00:00.000Z'),
      isAvailable: false,
      description: 'Signature estate currently off-market due to pending contract',
      imageUrls: ['https://images.brokeriq.com/cairo-15-a.jpg'],
    },

    // --- Alex Luxury Properties (15 units) ---
    {
      id: 'clh1alexprop0000000000001',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000001',
      title: 'Fouka Bay Lagoon Chalet',
      propertyType: PropertyType.CHALET,
      bedrooms: 2,
      bathrooms: 2,
      areaSqm: 110,
      priceMin: 4500000,
      priceMax: 6000000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Waterfront chalet overlooking crystal lagoon in Ras El Hekma',
      imageUrls: ['https://images.brokeriq.com/alex-01-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000002',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000002',
      title: 'Marassi Standalone Villa',
      propertyType: PropertyType.VILLA,
      bedrooms: 5,
      bathrooms: 5,
      areaSqm: 380,
      priceMin: 18000000,
      priceMax: 24000000,
      downPaymentPercent: 15,
      installmentYears: 6,
      finishing: FinishingType.FURNISHED,
      deliveryDate: new Date('2025-09-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Greek-style villa near Sidi Abdel Rahman beach with private pool',
      imageUrls: ['https://images.brokeriq.com/alex-02-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000003',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000003',
      title: 'San Stefano Royal Penthouse',
      propertyType: PropertyType.PENTHOUSE,
      bedrooms: 4,
      bathrooms: 4,
      areaSqm: 320,
      priceMin: 22000000,
      priceMax: 28000000,
      downPaymentPercent: 20,
      installmentYears: 4,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2025-03-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Direct Mediterranean panoramic view penthouse with full hotel services',
      imageUrls: ['https://images.brokeriq.com/alex-03-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000004',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000004',
      title: 'Palm Hills Alex Family Apartment',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 3,
      bathrooms: 3,
      areaSqm: 175,
      priceMin: 6500000,
      priceMax: 8500000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2027-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Family flat overlooking central green park in Smouha extension',
      imageUrls: ['https://images.brokeriq.com/alex-04-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000005',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000001',
      title: 'Fouka Bay Twin Villa',
      propertyType: PropertyType.TWIN_HOUSE,
      bedrooms: 4,
      bathrooms: 3,
      areaSqm: 245,
      priceMin: 9500000,
      priceMax: 12000000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Twin villa steps away from private sandy beachfront',
      imageUrls: ['https://images.brokeriq.com/alex-05-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000006',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000002',
      title: 'Marassi Marina Apartment',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 2,
      bathrooms: 2,
      areaSqm: 135,
      priceMin: 11000000,
      priceMax: 13500000,
      downPaymentPercent: 15,
      installmentYears: 5,
      finishing: FinishingType.FURNISHED,
      deliveryDate: new Date('2025-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Fully furnished residence directly overlooking Marassi Yacht Marina',
      imageUrls: ['https://images.brokeriq.com/alex-06-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000007',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000003',
      title: 'San Stefano Sea View Suite',
      propertyType: PropertyType.APARTMENT,
      bedrooms: 2,
      bathrooms: 2,
      areaSqm: 140,
      priceMin: 8000000,
      priceMax: 10000000,
      downPaymentPercent: 20,
      installmentYears: 3,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2025-03-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Luxury Corniche-facing flat in landmark tower',
      imageUrls: ['https://images.brokeriq.com/alex-07-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000008',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000004',
      title: 'Palm Hills Alex Townhouse',
      propertyType: PropertyType.TOWNHOUSE,
      bedrooms: 3,
      bathrooms: 3,
      areaSqm: 215,
      priceMin: 9000000,
      priceMax: 11500000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2027-12-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Townhouse with private entrance and garden terrace',
      imageUrls: ['https://images.brokeriq.com/alex-08-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000009',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000001',
      title: 'Fouka Bay Ground Chalet with Garden',
      propertyType: PropertyType.CHALET,
      bedrooms: 3,
      bathrooms: 2,
      areaSqm: 145,
      priceMin: 6200000,
      priceMax: 7800000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Ground level chalet with 80 sqm garden facing infinity pool',
      imageUrls: ['https://images.brokeriq.com/alex-09-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000010',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000002',
      title: 'Marassi Bay Luxury Villa',
      propertyType: PropertyType.VILLA,
      bedrooms: 6,
      bathrooms: 7,
      areaSqm: 520,
      priceMin: 45000000,
      priceMax: 55000000,
      downPaymentPercent: 20,
      installmentYears: 5,
      finishing: FinishingType.FURNISHED,
      deliveryDate: new Date('2026-03-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Ultra-exclusive golf course and beach view mansion',
      imageUrls: ['https://images.brokeriq.com/alex-10-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000011',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000003',
      title: 'San Stefano Office Suite',
      propertyType: PropertyType.OFFICE,
      bedrooms: null,
      bathrooms: 1,
      areaSqm: 105,
      priceMin: 7000000,
      priceMax: 9000000,
      downPaymentPercent: 20,
      installmentYears: 4,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2025-06-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Executive corporate office space with high-speed fiber connectivity',
      imageUrls: ['https://images.brokeriq.com/alex-11-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000012',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000004',
      title: 'Palm Hills Alex Retail Unit',
      propertyType: PropertyType.RETAIL,
      bedrooms: null,
      bathrooms: 1,
      areaSqm: 120,
      priceMin: 12000000,
      priceMax: 16000000,
      downPaymentPercent: 15,
      installmentYears: 6,
      finishing: FinishingType.CORE_AND_SHELL,
      deliveryDate: new Date('2027-03-31T00:00:00.000Z'),
      isAvailable: true,
      description: 'Main boulevard commercial unit suited for pharmacy or cafe',
      imageUrls: ['https://images.brokeriq.com/alex-12-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000013',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000004',
      title: 'Palm Hills Alex Duplex',
      propertyType: PropertyType.DUPLEX,
      bedrooms: 4,
      bathrooms: 3,
      areaSqm: 260,
      priceMin: 10500000,
      priceMax: 13000000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.SEMI_FINISHED,
      deliveryDate: new Date('2027-09-30T00:00:00.000Z'),
      isAvailable: true,
      description: 'Duplex unit with double-height ceiling living hall',
      imageUrls: ['https://images.brokeriq.com/alex-13-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000014',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000001',
      title: 'Fouka Bay Studio (Unavailable)',
      propertyType: PropertyType.CHALET,
      bedrooms: 1,
      bathrooms: 1,
      areaSqm: 65,
      priceMin: 3200000,
      priceMax: 3900000,
      downPaymentPercent: 10,
      installmentYears: 7,
      finishing: FinishingType.FULLY_FINISHED,
      deliveryDate: new Date('2026-06-30T00:00:00.000Z'),
      isAvailable: false,
      description: 'Studio unit currently held for staff hospitality',
      imageUrls: ['https://images.brokeriq.com/alex-14-a.jpg'],
    },
    {
      id: 'clh1alexprop0000000000015',
      brokerageId: brokerageAlex.id,
      projectId: 'clh1alexproj0000000000002',
      title: 'Marassi Marina Penthouse (Sold)',
      propertyType: PropertyType.PENTHOUSE,
      bedrooms: 4,
      bathrooms: 4,
      areaSqm: 290,
      priceMin: 26000000,
      priceMax: 32000000,
      downPaymentPercent: 15,
      installmentYears: 5,
      finishing: FinishingType.FURNISHED,
      deliveryDate: new Date('2025-06-30T00:00:00.000Z'),
      isAvailable: false,
      description: 'Penthouse sold to international buyer, off market',
      imageUrls: ['https://images.brokeriq.com/alex-15-a.jpg'],
    },
  ];

  for (const prop of propertiesSeed) {
    await prisma.property.upsert({
      where: { id: prop.id },
      update: {
        brokerageId: prop.brokerageId,
        projectId: prop.projectId,
        title: prop.title,
        propertyType: prop.propertyType,
        bedrooms: prop.bedrooms,
        bathrooms: prop.bathrooms,
        areaSqm: prop.areaSqm,
        priceMin: prop.priceMin,
        priceMax: prop.priceMax,
        downPaymentPercent: prop.downPaymentPercent,
        installmentYears: prop.installmentYears,
        finishing: prop.finishing,
        deliveryDate: prop.deliveryDate,
        isAvailable: prop.isAvailable,
        description: prop.description,
        imageUrls: prop.imageUrls,
      },
      create: {
        id: prop.id,
        brokerageId: prop.brokerageId,
        projectId: prop.projectId,
        title: prop.title,
        propertyType: prop.propertyType,
        bedrooms: prop.bedrooms,
        bathrooms: prop.bathrooms,
        areaSqm: prop.areaSqm,
        priceMin: prop.priceMin,
        priceMax: prop.priceMax,
        downPaymentPercent: prop.downPaymentPercent,
        installmentYears: prop.installmentYears,
        finishing: prop.finishing,
        deliveryDate: prop.deliveryDate,
        isAvailable: prop.isAvailable,
        description: prop.description,
        imageUrls: prop.imageUrls,
      },
    });
  }

  // =========================================================================
  // Property Options Seed (mixed feedback)
  // =========================================================================
  const propertyOptionsSeed = [
    // Cairo Prime Options
    {
      id: 'clh1cairoopt0000000000001',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000004', // Yasmine Farouk
      propertyId: 'clh1cairoprop000000000001',
      sentById: cairoBroker1.id,
      channel: ShareChannel.WHATSAPP,
      sendCount: 2,
      firstSentAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      feedback: PropertyFeedback.INTERESTED,
      feedbackNote: 'Client liked 3-bed layout and requested installment breakdown',
      feedbackAt: new Date(startOfDay.getTime() - 12 * 3600 * 1000),
    },
    {
      id: 'clh1cairoopt0000000000002',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000004',
      propertyId: 'clh1cairoprop000000000007',
      sentById: cairoBroker1.id,
      channel: ShareChannel.WHATSAPP,
      sendCount: 1,
      firstSentAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
      feedback: PropertyFeedback.NOT_INTERESTED,
      feedbackNote: 'Wants larger terrace space',
      feedbackAt: new Date(startOfDay.getTime() - 20 * 3600 * 1000),
    },
    {
      id: 'clh1cairoopt0000000000003',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000004',
      propertyId: 'clh1cairoprop000000000008',
      sentById: cairoBroker1.id,
      channel: ShareChannel.WHATSAPP,
      sendCount: 1,
      firstSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      feedback: PropertyFeedback.PENDING,
      feedbackNote: null,
      feedbackAt: null,
    },
    {
      id: 'clh1cairoopt0000000000004',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005', // Khaled Mansour
      propertyId: 'clh1cairoprop000000000002',
      sentById: cairoBroker1.id,
      channel: ShareChannel.CALL,
      sendCount: 1,
      firstSentAt: new Date(startOfDay.getTime() - 3 * 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 3 * 24 * 3600 * 1000),
      feedback: PropertyFeedback.VISIT_REQUESTED,
      feedbackNote: 'Site visit scheduled for weekend with sales representative',
      feedbackAt: new Date(startOfDay.getTime() - 2 * 24 * 3600 * 1000),
    },

    // Alex Luxury Options
    {
      id: 'clh1alexopt00000000000001',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000004', // Heba Fawzy
      propertyId: 'clh1alexprop0000000000004',
      sentById: alexBroker2.id,
      channel: ShareChannel.WHATSAPP,
      sendCount: 1,
      firstSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      feedback: PropertyFeedback.NEEDS_INFO,
      feedbackNote: 'Requested developer master plan and maintenance fees schedule',
      feedbackAt: new Date(startOfDay.getTime() - 10 * 3600 * 1000),
    },
    {
      id: 'clh1alexopt00000000000002',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000004',
      propertyId: 'clh1alexprop0000000000007',
      sentById: alexBroker2.id,
      channel: ShareChannel.WHATSAPP,
      sendCount: 1,
      firstSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      lastSentAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000),
      feedback: PropertyFeedback.INTERESTED,
      feedbackNote: 'Likes sea view; considering payment plan',
      feedbackAt: new Date(startOfDay.getTime() - 8 * 3600 * 1000),
    },
  ];

  for (const opt of propertyOptionsSeed) {
    await prisma.propertyOption.upsert({
      where: { id: opt.id },
      update: {
        brokerageId: opt.brokerageId,
        leadId: opt.leadId,
        propertyId: opt.propertyId,
        sentById: opt.sentById,
        channel: opt.channel,
        sendCount: opt.sendCount,
        firstSentAt: opt.firstSentAt,
        lastSentAt: opt.lastSentAt,
        feedback: opt.feedback,
        feedbackNote: opt.feedbackNote,
        feedbackAt: opt.feedbackAt,
      },
      create: {
        id: opt.id,
        brokerageId: opt.brokerageId,
        leadId: opt.leadId,
        propertyId: opt.propertyId,
        sentById: opt.sentById,
        channel: opt.channel,
        sendCount: opt.sendCount,
        firstSentAt: opt.firstSentAt,
        lastSentAt: opt.lastSentAt,
        feedback: opt.feedback,
        feedbackNote: opt.feedbackNote,
        feedbackAt: opt.feedbackAt,
      },
    });
  }

  // =========================================================================
  // Site Visits Seed (a few visits per broker: today, upcoming, completed, no-show)
  // =========================================================================
  const siteVisitsSeed = [
    // Cairo Broker 1
    {
      id: 'clh1cairosv0000000000001',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      projectId: 'clh1cairoproj000000000001',
      propertyId: 'clh1cairoprop000000000001',
      userId: cairoBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() + 15 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Palm Hills Sales Center Gate 1',
      note: 'Client visiting today',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at Palm Hills New Cairo',
      activityOccurredAt: new Date(startOfDay.getTime() - 2 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000002',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      projectId: 'clh1cairoproj000000000001',
      propertyId: 'clh1cairoprop000000000002',
      userId: cairoBroker1.id,
      scheduledAt: new Date(endOfDay.getTime() + 24 * 3600 * 1000 + 11 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Clubhouse Entrance',
      note: 'Upcoming tour of twin house',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at Palm Hills New Cairo',
      activityOccurredAt: new Date(startOfDay.getTime() - 5 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000003',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      projectId: 'clh1cairoproj000000000002',
      propertyId: 'clh1cairoprop000000000003',
      userId: cairoBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 10 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'ZED Park Gate 3',
      note: 'Duplex inspection',
      status: SiteVisitStatus.COMPLETED,
      rescheduleCount: 0,
      outcome: VisitOutcome.VERY_INTERESTED,
      outcomeNote: 'Client loved the park view and requested payment plan',
      cancelReason: null,
      completedAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 11 * 3600 * 1000),
      activityContent: 'Site visit completed: outcome VERY_INTERESTED - Client loved the park view and requested payment plan',
      activityOccurredAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 11 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000004',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000002',
      projectId: 'clh1cairoproj000000000003',
      propertyId: null,
      userId: cairoBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 14 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Badya Sales Pavilion',
      note: 'General master plan overview',
      status: SiteVisitStatus.NO_SHOW,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: 'Client phone was switched off',
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit marked as no-show: Client phone was switched off',
      activityOccurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 14 * 3600 * 1000 + 35 * 60 * 1000),
    },

    // Cairo Broker 2
    {
      id: 'clh1cairosv0000000000005',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      projectId: 'clh1cairoproj000000000001',
      propertyId: null,
      userId: cairoBroker2.id,
      scheduledAt: new Date(startOfDay.getTime() + 16 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Main Sales Center',
      note: 'Today visit for apartment',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at Palm Hills New Cairo',
      activityOccurredAt: new Date(startOfDay.getTime() - 3 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000006',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      projectId: 'clh1cairoproj000000000002',
      propertyId: null,
      userId: cairoBroker2.id,
      scheduledAt: new Date(endOfDay.getTime() + 24 * 3600 * 1000 + 14 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'ZED Tower Entrance',
      note: 'Upcoming villa visit',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at ZED Towers',
      activityOccurredAt: new Date(startOfDay.getTime() - 6 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000007',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      projectId: 'clh1cairoproj000000000001',
      propertyId: null,
      userId: cairoBroker2.id,
      scheduledAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 12 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Palm Hills Gate 2',
      note: 'Villa inspection',
      status: SiteVisitStatus.COMPLETED,
      rescheduleCount: 0,
      outcome: VisitOutcome.INTERESTED,
      outcomeNote: 'Client is comparing with another project',
      cancelReason: null,
      completedAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 13 * 3600 * 1000),
      activityContent: 'Site visit completed: outcome INTERESTED',
      activityOccurredAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 13 * 3600 * 1000),
    },
    {
      id: 'clh1cairosv0000000000008',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000007',
      projectId: 'clh1cairoproj000000000003',
      propertyId: null,
      userId: cairoBroker2.id,
      scheduledAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 16 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Badya Hub',
      note: 'Apartment model unit',
      status: SiteVisitStatus.NO_SHOW,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: 'Client got stuck in traffic',
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit marked as no-show: Client got stuck in traffic',
      activityOccurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 16 * 3600 * 1000 + 40 * 60 * 1000),
    },

    // Alex Broker 1
    {
      id: 'clh1alexsv000000000000001',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000003',
      projectId: 'clh1alexproj0000000000001',
      propertyId: null,
      userId: alexBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() + 14 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Fouka Bay Main Gate',
      note: 'Chalet visit today',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at Fouka Bay',
      activityOccurredAt: new Date(startOfDay.getTime() - 4 * 3600 * 1000),
    },
    {
      id: 'clh1alexsv000000000000002',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000003',
      projectId: 'clh1alexproj0000000000002',
      propertyId: null,
      userId: alexBroker1.id,
      scheduledAt: new Date(endOfDay.getTime() + 24 * 3600 * 1000 + 12 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Marassi Clubhouse',
      note: 'Upcoming villa visit',
      status: SiteVisitStatus.SCHEDULED,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: null,
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit scheduled at Marassi',
      activityOccurredAt: new Date(startOfDay.getTime() - 8 * 3600 * 1000),
    },
    {
      id: 'clh1alexsv000000000000003',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000003',
      projectId: 'clh1alexproj0000000000003',
      propertyId: null,
      userId: alexBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 11 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'San Stefano Seafront Reception',
      note: 'Apartment inspection',
      status: SiteVisitStatus.COMPLETED,
      rescheduleCount: 0,
      outcome: VisitOutcome.VERY_INTERESTED,
      outcomeNote: 'Ready to proceed with contract drafting',
      cancelReason: null,
      completedAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 12 * 3600 * 1000),
      activityContent: 'Site visit completed: outcome VERY_INTERESTED - Ready to proceed with contract drafting',
      activityOccurredAt: new Date(startOfDay.getTime() - 48 * 3600 * 1000 + 12 * 3600 * 1000),
    },
    {
      id: 'clh1alexsv000000000000004',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000002',
      projectId: 'clh1alexproj0000000000004',
      propertyId: null,
      userId: alexBroker1.id,
      scheduledAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 15 * 3600 * 1000),
      durationMinutes: 60,
      meetingPoint: 'Palm Hills Alex Gate 1',
      note: 'Model unit inspection',
      status: SiteVisitStatus.NO_SHOW,
      rescheduleCount: 0,
      outcome: null,
      outcomeNote: 'Client had sudden personal commitment',
      cancelReason: null,
      completedAt: null,
      activityContent: 'Site visit marked as no-show: Client had sudden personal commitment',
      activityOccurredAt: new Date(startOfDay.getTime() - 24 * 3600 * 1000 + 15 * 3600 * 1000 + 35 * 60 * 1000),
    },
  ];

  for (const sv of siteVisitsSeed) {
    await prisma.siteVisit.upsert({
      where: { id: sv.id },
      update: {
        brokerageId: sv.brokerageId,
        leadId: sv.leadId,
        projectId: sv.projectId,
        propertyId: sv.propertyId,
        userId: sv.userId,
        scheduledAt: sv.scheduledAt,
        durationMinutes: sv.durationMinutes,
        meetingPoint: sv.meetingPoint,
        note: sv.note,
        status: sv.status,
        rescheduleCount: sv.rescheduleCount,
        outcome: sv.outcome,
        outcomeNote: sv.outcomeNote,
        cancelReason: sv.cancelReason,
        completedAt: sv.completedAt,
      },
      create: {
        id: sv.id,
        brokerageId: sv.brokerageId,
        leadId: sv.leadId,
        projectId: sv.projectId,
        propertyId: sv.propertyId,
        userId: sv.userId,
        scheduledAt: sv.scheduledAt,
        durationMinutes: sv.durationMinutes,
        meetingPoint: sv.meetingPoint,
        note: sv.note,
        status: sv.status,
        rescheduleCount: sv.rescheduleCount,
        outcome: sv.outcome,
        outcomeNote: sv.outcomeNote,
        cancelReason: sv.cancelReason,
        completedAt: sv.completedAt,
      },
    });

    await prisma.activity.upsert({
      where: { id: `act-${sv.id}` },
      update: {
        content: sv.activityContent,
        occurredAt: sv.activityOccurredAt,
      },
      create: {
        id: `act-${sv.id}`,
        brokerageId: sv.brokerageId,
        leadId: sv.leadId,
        userId: sv.userId,
        type: ActivityType.SITE_VISIT,
        content: sv.activityContent,
        occurredAt: sv.activityOccurredAt,
      },
    });
  }

  // =========================================================================
  // Offers (Negotiation History)
  // =========================================================================
  console.log('Seeding negotiation offers...');

  const threeDaysAgo = new Date(
    startOfDay.getTime() - 3 * 24 * 3600 * 1000 + 10 * 3600 * 1000,
  );
  const twoDaysAgo = new Date(
    startOfDay.getTime() - 2 * 24 * 3600 * 1000 + 11 * 3600 * 1000,
  );
  const oneDayAgo = new Date(
    startOfDay.getTime() - 24 * 3600 * 1000 + 14 * 3600 * 1000,
  );
  const twelveHoursAgo = new Date(startOfDay.getTime() - 12 * 3600 * 1000);
  const futureDelivery = new Date(
    startOfDay.getTime() + 730 * 24 * 3600 * 1000,
  ); // 2 years

  const offersSeed = [
    // 1. Sherif Radwan (clh1cairo0001000000000005) - v1 SUPERSEDED, v2 PROPOSED
    {
      id: 'clh1cairooff0000000000001',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      propertyId: 'clh1cairoprop000000000005',
      createdById: cairoBroker1.id,
      version: 1,
      unitCode: 'PH-401',
      floor: 4,
      areaSqm: 280,
      totalPrice: 15000000,
      downPaymentAmount: 3000000,
      installmentYears: 6,
      discountPercent: 0,
      maintenanceDeposit: 1200000,
      deliveryDate: futureDelivery,
      paymentPlanNotes:
        'Initial proposal: 20% down, 6 years equal quarterly installments',
      status: OfferStatus.SUPERSEDED,
      clientResponseNote: null,
      respondedAt: null,
      createdAt: threeDaysAgo,
      activityContent:
        'Offer v1 for Il Bosco Green Penthouse (unit PH-401): 15M EGP, 20% down, 6 years',
    },
    {
      id: 'clh1cairooff0000000000002',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000005',
      propertyId: 'clh1cairoprop000000000005',
      createdById: cairoBroker1.id,
      version: 2,
      unitCode: 'PH-401',
      floor: 4,
      areaSqm: 280,
      totalPrice: 14500000,
      downPaymentAmount: 2175000,
      installmentYears: 8,
      discountPercent: 3.33,
      maintenanceDeposit: 1160000,
      deliveryDate: futureDelivery,
      paymentPlanNotes:
        'Revised terms: 15% down, 8 years installments with discounted maintenance',
      status: OfferStatus.PROPOSED,
      clientResponseNote: null,
      respondedAt: null,
      createdAt: oneDayAgo,
      activityContent:
        'Offer v2 for Il Bosco Green Penthouse (unit PH-401): 14.5M EGP, 15% down, 8 years',
    },

    // 2. Nader Seif (clh1cairo0001000000000010) - Lead in NEGOTIATION with ACCEPTED offer ready for deal step
    {
      id: 'clh1cairooff0000000000003',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000010',
      propertyId: 'clh1cairoprop000000000002',
      createdById: cairoLeader.id,
      version: 1,
      unitCode: 'V-102',
      floor: 1,
      areaSqm: 350,
      totalPrice: 22000000,
      downPaymentAmount: 3300000,
      installmentYears: 7,
      discountPercent: 5.0,
      maintenanceDeposit: 1760000,
      deliveryDate: futureDelivery,
      paymentPlanNotes:
        'Agreed 15% down payment, 7 years quarterly installments with 5% discount',
      status: OfferStatus.ACCEPTED,
      clientResponseNote:
        'Client accepted 15% down payment and 7-year installment schedule',
      respondedAt: twelveHoursAgo,
      createdAt: twoDaysAgo,
      activityContent:
        'Offer v1 for Palm Hills Standalone Villa (unit V-102): 22M EGP, 15% down, 7 years',
      acceptedActivityContent:
        'Client accepted offer v1 for Palm Hills Standalone Villa: Client accepted 15% down payment and 7-year installment schedule',
    },

    // 3. Ingy Shawky (clh1alex00001000000000005) - v1 SUPERSEDED, v2 PROPOSED
    {
      id: 'clh1alexoff00000000000001',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000005',
      propertyId: 'clh1alexprop0000000000003',
      createdById: alexBroker2.id,
      version: 1,
      unitCode: 'R-2201',
      floor: 22,
      areaSqm: 320,
      totalPrice: 26000000,
      downPaymentAmount: 5200000,
      installmentYears: 5,
      discountPercent: 0,
      maintenanceDeposit: 2080000,
      deliveryDate: futureDelivery,
      paymentPlanNotes: 'Initial 20% down, 5 years equal installments',
      status: OfferStatus.SUPERSEDED,
      clientResponseNote: null,
      respondedAt: null,
      createdAt: threeDaysAgo,
      activityContent:
        'Offer v1 for San Stefano Royal Penthouse (unit R-2201): 26M EGP, 20% down, 5 years',
      acceptedActivityContent: null,
    },
    {
      id: 'clh1alexoff00000000000002',
      brokerageId: brokerageAlex.id,
      leadId: 'clh1alex00001000000000005',
      propertyId: 'clh1alexprop0000000000003',
      createdById: alexBroker2.id,
      version: 2,
      unitCode: 'R-2201',
      floor: 22,
      areaSqm: 320,
      totalPrice: 25000000,
      downPaymentAmount: 3750000,
      installmentYears: 7,
      discountPercent: 3.85,
      maintenanceDeposit: 2000000,
      deliveryDate: futureDelivery,
      paymentPlanNotes:
        'Agreed extended installments to 7 years with 15% down payment',
      status: OfferStatus.PROPOSED,
      clientResponseNote: null,
      respondedAt: null,
      createdAt: oneDayAgo,
      activityContent:
        'Offer v2 for San Stefano Royal Penthouse (unit R-2201): 25M EGP, 15% down, 7 years',
      acceptedActivityContent: null,
    },

    // 4. Dina Mansour (clh1cairo0001000000000008) - Closed deal on accepted offer
    {
      id: 'clh1cairooff0000000000004',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      propertyId: 'clh1cairoprop000000000002',
      createdById: cairoBroker2.id,
      version: 1,
      unitCode: 'V-101',
      floor: 1,
      areaSqm: 350,
      totalPrice: 20000000,
      downPaymentAmount: 3000000,
      installmentYears: 6,
      discountPercent: 5.0,
      maintenanceDeposit: 1600000,
      deliveryDate: futureDelivery,
      paymentPlanNotes:
        'Agreed 15% down payment, 6 years installments with 5% discount',
      status: OfferStatus.ACCEPTED,
      clientResponseNote:
        'Client accepted offer and proceeded to contract signing',
      respondedAt: twelveHoursAgo,
      createdAt: twoDaysAgo,
      activityContent:
        'Offer v1 for Palm Hills Standalone Villa (unit V-101): 20M EGP, 15% down, 6 years',
      acceptedActivityContent:
        'Client accepted offer v1 for Palm Hills Standalone Villa: Client accepted offer and proceeded to contract signing',
    },
  ];

  for (const off of offersSeed) {
    await prisma.offer.upsert({
      where: { id: off.id },
      update: {
        brokerageId: off.brokerageId,
        leadId: off.leadId,
        propertyId: off.propertyId,
        createdById: off.createdById,
        version: off.version,
        unitCode: off.unitCode,
        floor: off.floor,
        areaSqm: off.areaSqm,
        totalPrice: off.totalPrice,
        downPaymentAmount: off.downPaymentAmount,
        installmentYears: off.installmentYears,
        discountPercent: off.discountPercent,
        maintenanceDeposit: off.maintenanceDeposit,
        deliveryDate: off.deliveryDate,
        paymentPlanNotes: off.paymentPlanNotes,
        status: off.status,
        clientResponseNote: off.clientResponseNote,
        respondedAt: off.respondedAt,
        createdAt: off.createdAt,
      },
      create: {
        id: off.id,
        brokerageId: off.brokerageId,
        leadId: off.leadId,
        propertyId: off.propertyId,
        createdById: off.createdById,
        version: off.version,
        unitCode: off.unitCode,
        floor: off.floor,
        areaSqm: off.areaSqm,
        totalPrice: off.totalPrice,
        downPaymentAmount: off.downPaymentAmount,
        installmentYears: off.installmentYears,
        discountPercent: off.discountPercent,
        maintenanceDeposit: off.maintenanceDeposit,
        deliveryDate: off.deliveryDate,
        paymentPlanNotes: off.paymentPlanNotes,
        status: off.status,
        clientResponseNote: off.clientResponseNote,
        respondedAt: off.respondedAt,
        createdAt: off.createdAt,
      },
    });

    await prisma.activity.upsert({
      where: { id: `act-${off.id}` },
      update: {
        content: off.activityContent,
        occurredAt: off.createdAt,
      },
      create: {
        id: `act-${off.id}`,
        brokerageId: off.brokerageId,
        leadId: off.leadId,
        userId: off.createdById,
        type: ActivityType.OFFER,
        content: off.activityContent,
        occurredAt: off.createdAt,
      },
    });

    if (off.acceptedActivityContent && off.respondedAt) {
      await prisma.activity.upsert({
        where: { id: `act-${off.id}-accepted` },
        update: {
          content: off.acceptedActivityContent,
          occurredAt: off.respondedAt,
        },
        create: {
          id: `act-${off.id}-accepted`,
          brokerageId: off.brokerageId,
          leadId: off.leadId,
          userId: off.createdById,
          type: ActivityType.OFFER,
          content: off.acceptedActivityContent,
          occurredAt: off.respondedAt,
        },
      });
    }
  }

  // =========================================================================
  // Seed Closed Deal for Dina Mansour (clh1cairo0001000000000008)
  // =========================================================================
  await prisma.deal.upsert({
    where: { id: 'clh1cairodeal000000000001' },
    update: {
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      offerId: 'clh1cairooff0000000000004',
      propertyId: 'clh1cairoprop000000000002',
      closedById: cairoBroker2.id,
      contractNumber: 'PH-2026/101',
      signedAt: twelveHoursAgo,
      finalPrice: 20000000,
      downPaymentAmount: 3000000,
      installmentYears: 6,
      commissionPercent: 2.5,
      commissionAmount: 500000,
      notes: 'Contracts signed for villa',
    },
    create: {
      id: 'clh1cairodeal000000000001',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      offerId: 'clh1cairooff0000000000004',
      propertyId: 'clh1cairoprop000000000002',
      closedById: cairoBroker2.id,
      contractNumber: 'PH-2026/101',
      signedAt: twelveHoursAgo,
      finalPrice: 20000000,
      downPaymentAmount: 3000000,
      installmentYears: 6,
      commissionPercent: 2.5,
      commissionAmount: 500000,
      notes: 'Contracts signed for villa',
    },
  });

  await prisma.activity.upsert({
    where: { id: 'act-cairo-deal-status-change' },
    update: {
      content: 'Deal closed: Palm Hills Standalone Villa (unit V-101)',
      occurredAt: twelveHoursAgo,
    },
    create: {
      id: 'act-cairo-deal-status-change',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      userId: cairoBroker2.id,
      type: ActivityType.STATUS_CHANGE,
      fromStatus: LeadStatus.NEGOTIATION,
      toStatus: LeadStatus.WON,
      content: 'Deal closed: Palm Hills Standalone Villa (unit V-101)',
      occurredAt: twelveHoursAgo,
    },
  });

  await prisma.activity.upsert({
    where: { id: 'act-cairo-deal-closed' },
    update: {
      content:
        'Deal closed: Palm Hills Standalone Villa (unit V-101) for 20M EGP',
      occurredAt: twelveHoursAgo,
    },
    create: {
      id: 'act-cairo-deal-closed',
      brokerageId: brokerageCairo.id,
      leadId: 'clh1cairo0001000000000008',
      userId: cairoBroker2.id,
      type: ActivityType.DEAL_CLOSED,
      content:
        'Deal closed: Palm Hills Standalone Villa (unit V-101) for 20M EGP',
      occurredAt: twelveHoursAgo,
    },
  });

  // =========================================================================
  // Seed In-App Notifications (Cairo Brokers)
  // =========================================================================
  // Derived from the seeded follow-ups, visits and leads, with the same dedupe keys and wording
  // the reminder scheduler uses, so a later scheduler run upserts onto these instead of
  // duplicating them. Idempotent through the unique (userId, dedupeKey).
  const seedNotificationsFor = async (
    user: { id: string },
    readAssignment: boolean,
  ) => {
    const rows: Prisma.NotificationCreateManyInput[] = [];

    const assignedLead = await prisma.lead.findFirst({
      where: { assignedToId: user.id },
      orderBy: { id: 'asc' },
      select: { id: true, fullName: true },
    });
    if (assignedLead) {
      rows.push({
        brokerageId: brokerageCairo.id,
        userId: user.id,
        type: NotificationType.LEAD_ASSIGNED,
        title: 'New lead assigned',
        body: `Lead ${assignedLead.fullName} has been assigned to you`,
        leadId: assignedLead.id,
        dedupeKey: `LEAD_ASSIGNED:${assignedLead.id}:${user.id}`,
        readAt: readAssignment ? new Date(Date.now() - 5 * 3600 * 1000) : null,
        createdAt: new Date(Date.now() - 6 * 3600 * 1000),
      });
    }

    const followUp = await prisma.followUp.findFirst({
      where: {
        userId: user.id,
        status: FollowUpStatus.PENDING,
        lead: { assignedToId: user.id },
      },
      orderBy: { dueAt: 'asc' },
      include: { lead: { select: { fullName: true } } },
    });
    if (followUp) {
      rows.push({
        brokerageId: brokerageCairo.id,
        userId: user.id,
        type: NotificationType.FOLLOW_UP_DUE,
        title: 'Follow-up due',
        body: `${followUp.type} with ${followUp.lead.fullName} at ${formatCairoTime(followUp.dueAt)}`,
        leadId: followUp.leadId,
        entityId: followUp.id,
        dedupeKey: buildFollowUpDedupeKey(followUp.id, followUp.dueAt),
        createdAt: new Date(Date.now() - 60 * 60 * 1000),
      });
    }

    const visit = await prisma.siteVisit.findFirst({
      where: {
        userId: user.id,
        status: SiteVisitStatus.SCHEDULED,
        lead: { assignedToId: user.id },
      },
      orderBy: { scheduledAt: 'asc' },
      include: { project: { select: { name: true } } },
    });
    if (visit) {
      rows.push({
        brokerageId: brokerageCairo.id,
        userId: user.id,
        type: NotificationType.SITE_VISIT_UPCOMING,
        title: 'Upcoming site visit',
        body: `Site visit at ${visit.project.name} at ${formatCairoTime(visit.scheduledAt)}`,
        leadId: visit.leadId,
        entityId: visit.id,
        dedupeKey: buildSiteVisitDedupeKey(visit.id, visit.scheduledAt),
        readAt: new Date(Date.now() - 30 * 60 * 1000),
        createdAt: new Date(Date.now() - 2 * 3600 * 1000),
      });
    }

    await prisma.notification.createMany({ data: rows, skipDuplicates: true });
  };

  await seedNotificationsFor(cairoBroker1, false);
  await seedNotificationsFor(cairoBroker2, true);

  // =========================================================================
  // Seed Coaching Session (Cairo Leader -> Cairo Broker 1)
  // =========================================================================
  const tomorrowDue = new Date(now.getTime() + 24 * 3600 * 1000);
  const fiveDaysDue = new Date(now.getTime() + 5 * 24 * 3600 * 1000);

  const coachingSessionData = {
    brokerageId: brokerageCairo.id,
    teamLeaderId: cairoLeader.id,
    brokerId: cairoBroker1.id,
    topic: CoachingTopic.FOLLOW_UP_DISCIPLINE,
    notes:
      'Review overdue follow-up discipline on Ahmed Zaki and ensure next touchpoints are logged promptly.',
    leadId: 'clh1cairo0001000000000001',
  };
  await prisma.coachingSession.upsert({
    where: { id: 'clh1cairocoach00000000001' },
    update: coachingSessionData,
    create: { id: 'clh1cairocoach00000000001', ...coachingSessionData },
  });

  for (const { id, title, dueAt } of [
    {
      id: 'clh1cairocoachitem0000001',
      title: 'Call Ahmed Zaki and schedule next follow-up reminder',
      dueAt: tomorrowDue,
    },
    {
      id: 'clh1cairocoachitem0000002',
      title: 'Audit all open leads for missing next follow-up dates',
      dueAt: fiveDaysDue,
    },
  ]) {
    const itemData = {
      brokerageId: brokerageCairo.id,
      sessionId: 'clh1cairocoach00000000001',
      brokerId: cairoBroker1.id,
      title,
      dueAt,
      status: CoachingItemStatus.OPEN,
      completedAt: null,
    };
    await prisma.coachingActionItem.upsert({
      where: { id },
      update: itemData,
      create: { id, ...itemData },
    });
  }

  // =========================================================================
  // Seed Team Targets (current & next quarter per seeded team)
  // =========================================================================
  const currentQuarterStart = cairoQuarterStartDate(now);
  const nextQuarterStart = nextCairoQuarterStartDate(now);
  const seededTeamTargets = [
    {
      brokerageId: brokerageCairo.id,
      teamId: cairoTeam.id,
      leaderId: cairoLeader.id,
      memberIds: [cairoLeader.id, cairoBroker1.id, cairoBroker2.id],
    },
    {
      brokerageId: brokerageAlex.id,
      teamId: alexTeam.id,
      leaderId: alexLeader.id,
      memberIds: [alexLeader.id, alexBroker1.id, alexBroker2.id],
    },
  ];
  const TEAM_DEALS_TARGET = 48;
  const TEAM_SALES_VALUE_EGP = 360_000_000;

  for (const cfg of seededTeamTargets) {
    const currentTeamTarget = await prisma.teamTarget.upsert({
      where: {
        teamId_quarterStart: {
          teamId: cfg.teamId,
          quarterStart: currentQuarterStart,
        },
      },
      update: {
        brokerageId: cfg.brokerageId,
        dealsTarget: TEAM_DEALS_TARGET,
        salesValueEgp: TEAM_SALES_VALUE_EGP,
        setByLabel: 'Sales manager',
        splitSavedAt: now,
        splitSavedById: cfg.leaderId,
      },
      create: {
        brokerageId: cfg.brokerageId,
        teamId: cfg.teamId,
        quarterStart: currentQuarterStart,
        dealsTarget: TEAM_DEALS_TARGET,
        salesValueEgp: TEAM_SALES_VALUE_EGP,
        setByLabel: 'Sales manager',
        splitSavedAt: now,
        splitSavedById: cfg.leaderId,
      },
    });

    const baseSplit = Math.floor(TEAM_DEALS_TARGET / cfg.memberIds.length);
    const remainder = TEAM_DEALS_TARGET % cfg.memberIds.length;
    for (let i = 0; i < cfg.memberIds.length; i++) {
      const userId = cfg.memberIds[i];
      const dealsTarget = baseSplit + (i < remainder ? 1 : 0);
      await prisma.brokerTarget.upsert({
        where: {
          teamTargetId_userId: {
            teamTargetId: currentTeamTarget.id,
            userId,
          },
        },
        update: {
          brokerageId: cfg.brokerageId,
          dealsTarget,
        },
        create: {
          brokerageId: cfg.brokerageId,
          teamTargetId: currentTeamTarget.id,
          userId,
          dealsTarget,
        },
      });
    }

    await prisma.teamTarget.upsert({
      where: {
        teamId_quarterStart: {
          teamId: cfg.teamId,
          quarterStart: nextQuarterStart,
        },
      },
      update: {
        brokerageId: cfg.brokerageId,
        dealsTarget: TEAM_DEALS_TARGET,
        salesValueEgp: TEAM_SALES_VALUE_EGP,
        setByLabel: 'Sales manager',
      },
      create: {
        brokerageId: cfg.brokerageId,
        teamId: cfg.teamId,
        quarterStart: nextQuarterStart,
        dealsTarget: TEAM_DEALS_TARGET,
        salesValueEgp: TEAM_SALES_VALUE_EGP,
        setByLabel: 'Sales manager',
      },
    });
  }

  // =========================================================================
  // Invariant Recompute: nextFollowUpAt and lastContactedAt for every lead
  // =========================================================================
  const allLeads = await prisma.lead.findMany({ select: { id: true } });
  for (const l of allLeads) {
    // 1. Recompute nextFollowUpAt via shared invariant helper
    await recomputeLeadNextFollowUp(prisma, l.id);

    // 2. Set lastContactedAt to max(occurredAt) of CALL or WHATSAPP activities
    const latestContact = await prisma.activity.findFirst({
      where: {
        leadId: l.id,
        type: { in: [ActivityType.CALL, ActivityType.WHATSAPP] },
      },
      orderBy: { occurredAt: 'desc' },
      select: { occurredAt: true },
    });

    if (latestContact) {
      await prisma.lead.update({
        where: { id: l.id },
        data: { lastContactedAt: latestContact.occurredAt },
      });
    }
  }

  console.log('Multi-tenant seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
