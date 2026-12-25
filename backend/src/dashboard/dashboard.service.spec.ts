import { jest } from '@jest/globals';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  FollowUpStatus,
  LeadStatus,
  SiteVisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TeamAccessService } from '../team/team-access.service';
import { DashboardService } from './dashboard.service';
import { DashboardPeriod } from './dto/dashboard-query.dto';

describe('DashboardService (Scoping & Query Building)', () => {
  let service: DashboardService;
  let mockPrisma: any;
  let mockTeamAccessService: { getLedTeamMemberIds: jest.Mock };

  const callerId = 'user-broker-cairo-1';
  const refDate = new Date('2026-10-24T12:00:00.000Z');

  let rawQueryValues: unknown[][];

  beforeEach(() => {
    rawQueryValues = [];
    mockPrisma = {
      tenant: {
        activity: {
          groupBy: jest.fn().mockImplementation((args) => {
            if (args.by.includes('type')) {
              return Promise.resolve([
                { type: ActivityType.CALL, _count: { id: 10 } },
                { type: ActivityType.WHATSAPP, _count: { id: 5 } },
                { type: ActivityType.NOTE, _count: { id: 3 } },
                { type: ActivityType.PROPERTIES_SHARED, _count: { id: 2 } },
              ]);
            }
            if (args.by.includes('toStatus')) {
              return Promise.resolve([
                { toStatus: LeadStatus.CONTACTED, _count: { id: 4 } },
                { toStatus: LeadStatus.LOST, _count: { id: 1 } },
              ]);
            }
            return Promise.resolve([]);
          }),
          count: jest.fn().mockResolvedValue(7), // answered calls
        },
        lead: {
          groupBy: jest.fn().mockResolvedValue([
            { status: LeadStatus.NEW, _count: { id: 2 } },
            { status: LeadStatus.CONTACTED, _count: { id: 5 } },
            { status: LeadStatus.WON, _count: { id: 1 } },
          ]),
          count: jest.fn().mockResolvedValue(3), // new leads assigned
        },
        siteVisit: {
          groupBy: jest.fn().mockResolvedValue([
            { status: SiteVisitStatus.SCHEDULED, _count: { id: 2 } },
            { status: SiteVisitStatus.COMPLETED, _count: { id: 3 } },
          ]),
        },
        offer: {
          count: jest
            .fn()
            .mockResolvedValueOnce(5) // proposed
            .mockResolvedValueOnce(2) // accepted
            .mockResolvedValueOnce(1), // rejected
        },
        deal: {
          aggregate: jest.fn().mockResolvedValue({
            _count: { id: 2 },
            _sum: {
              finalPrice: '15000000.00',
              commissionAmount: '375000.00',
            },
          }),
        },
        followUp: {
          count: jest.fn().mockResolvedValue(2), // overdueNow
        },
      },
      tenantTransaction: jest.fn().mockImplementation(async (callback) => {
        const mockTx = {
          // Raw queries: unique leads contacted (COUNT DISTINCT) and follow-up punctuality
          $queryRaw: jest
            .fn()
            .mockImplementation(
              (strings: TemplateStringsArray, ...values: unknown[]) => {
                rawQueryValues.push(values);
                return Promise.resolve(
                  strings.join('?').includes('COUNT(DISTINCT')
                    ? [{ count: 4 }]
                    : [
                        {
                          dueInPeriod: 8,
                          completedOnTime: 6,
                          completedLate: 1,
                        },
                      ],
                );
              },
            ),
        };
        return callback(mockTx);
      }),
    };

    mockTeamAccessService = {
      getLedTeamMemberIds: jest.fn().mockResolvedValue([]),
    };

    service = new DashboardService(
      mockPrisma as unknown as PrismaService,
      mockTeamAccessService as unknown as TeamAccessService,
    );
  });

  it('scopes all queries to the caller and correctly formats dashboard statistics', async () => {
    const result = await service.getBrokerDashboard(
      callerId,
      DashboardPeriod.WEEK,
      refDate,
    );

    // 1. Scoping verification: Activity groupBy
    const activityGroupByCalls = mockPrisma.tenant.activity.groupBy.mock.calls;
    expect(activityGroupByCalls.length).toBeGreaterThanOrEqual(2);
    for (const call of activityGroupByCalls) {
      expect(call[0].where.userId).toBe(callerId);
    }
    expect(activityGroupByCalls[0][0].where.direction).toBe(
      ActivityDirection.OUTBOUND,
    );
    // Both raw queries are scoped to the caller too
    expect(rawQueryValues).toHaveLength(2);
    for (const values of rawQueryValues) {
      expect(values).toContain(callerId);
    }

    // Answered calls count scope
    expect(mockPrisma.tenant.activity.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: callerId,
          type: ActivityType.CALL,
          callOutcome: CallOutcome.ANSWERED,
        }),
      }),
    );

    // 2. Scoping: Pipeline lead groupBy (assignedToId = callerId)
    expect(mockPrisma.tenant.lead.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignedToId: callerId },
      }),
    );

    // 3. Scoping: Movement newLeadsAssigned (assignedToId = callerId)
    expect(mockPrisma.tenant.lead.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ assignedToId: callerId }),
      }),
    );

    // 4. Scoping: Site visits (userId = callerId)
    expect(mockPrisma.tenant.siteVisit.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: callerId }),
      }),
    );

    // 5. Scoping: Offers (createdById = callerId)
    for (const call of mockPrisma.tenant.offer.count.mock.calls) {
      expect(call[0].where.createdById).toBe(callerId);
    }

    // 6. Scoping: Deals (closedById = callerId)
    expect(mockPrisma.tenant.deal.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ closedById: callerId }),
      }),
    );

    // 7. Scoping: Overdue now (userId = callerId and lead.assignedToId = callerId)
    expect(mockPrisma.tenant.followUp.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: callerId,
          status: FollowUpStatus.PENDING,
          lead: { assignedToId: callerId },
        }),
      }),
    );

    // Result value mappings
    expect(result.activity).toEqual({
      calls: 10,
      answeredCalls: 7,
      whatsappMessages: 5,
      notes: 3,
      propertiesShared: 2,
      uniqueLeadsContacted: 4,
    });

    expect(result.pipeline.total).toBe(8); // 2 + 5 + 1
    expect(result.pipeline.byStatus[LeadStatus.NEW]).toBe(2);
    expect(result.pipeline.byStatus[LeadStatus.CONTACTED]).toBe(5);
    expect(result.pipeline.byStatus[LeadStatus.WON]).toBe(1);
    expect(result.pipeline.byStatus[LeadStatus.QUALIFIED]).toBe(0);

    expect(result.movement.newLeadsAssigned).toBe(3);
    expect(result.movement.movedTo[LeadStatus.CONTACTED]).toBe(4);
    expect(result.movement.movedTo[LeadStatus.LOST]).toBe(1);
    expect(result.movement.lost).toBe(1);

    expect(result.visits).toEqual({
      scheduled: 2,
      completed: 3,
      noShow: 0,
      cancelled: 0,
    });

    expect(result.offers).toEqual({
      proposed: 5,
      accepted: 2,
      rejected: 1,
    });

    expect(result.deals).toEqual({
      count: 2,
      totalValue: 15000000,
      totalCommission: 375000,
    });

    expect(result.followUps).toEqual({
      dueInPeriod: 8,
      completedOnTime: 6,
      completedLate: 1,
      overdueNow: 2,
    });
  });

  describe('getTeamDashboard', () => {
    it('returns zero totals and empty members when TL leads no team', async () => {
      mockTeamAccessService.getLedTeamMemberIds.mockResolvedValue([]);

      const result = await service.getTeamDashboard(
        'tl-no-team',
        DashboardPeriod.WEEK,
        refDate,
      );

      expect(result.members).toEqual([]);
      expect(result.totals).toEqual({
        activeLeads: 0,
        newLeadsInPeriod: 0,
        contactedRate: 0,
        overdueFollowUps: 0,
        siteVisitsCompleted: 0,
        dealsWon: 0,
        commission: '0.00',
        leadsWithdrawnFrom: 0,
        leadsReceived: 0,
        coachingOpenItems: 0,
        coachingOverdueItems: 0,
      });
    });

    it('uses grouped queries, exact decimal commission sum, and recomputes totals contactedRate', async () => {
      const memberIds = ['usr-b1', 'usr-b2'];
      mockTeamAccessService.getLedTeamMemberIds.mockResolvedValue(memberIds);

      mockPrisma.tenant.user = {
        findMany: jest.fn().mockResolvedValue([
          { id: 'usr-b1', fullName: 'Amr', seniority: 'MID', isActive: true },
          {
            id: 'usr-b2',
            fullName: 'Salma',
            seniority: 'JUNIOR',
            isActive: false,
          },
        ]),
      };
      mockPrisma.tenant.lead.groupBy = jest.fn().mockResolvedValue([
        { assignedToId: 'usr-b1', _count: { id: 3 } },
        { assignedToId: 'usr-b2', _count: { id: 2 } },
      ]);
      mockPrisma.tenant.siteVisit.groupBy = jest
        .fn()
        .mockResolvedValue([{ userId: 'usr-b1', _count: { id: 2 } }]);
      mockPrisma.tenant.deal.groupBy = jest.fn().mockResolvedValue([
        {
          closedById: 'usr-b1',
          _count: { id: 1 },
          _sum: { commissionAmount: '10000.10' },
        },
        {
          closedById: 'usr-b2',
          _count: { id: 1 },
          _sum: { commissionAmount: '20000.20' },
        },
      ]);
      mockPrisma.tenant.activity.groupBy = jest
        .fn()
        .mockResolvedValueOnce([{ fromUserId: 'usr-b1', _count: { id: 1 } }])
        .mockResolvedValueOnce([{ toUserId: 'usr-b2', _count: { id: 1 } }]);

      mockPrisma.tenantTransaction = jest
        .fn()
        .mockImplementation(async (callback) => {
          const mockTx = {
            $queryRaw: jest
              .fn()
              .mockImplementation((strings: TemplateStringsArray) => {
                const sql = strings.join('?');
                if (sql.includes('member_new_leads')) {
                  return Promise.resolve([
                    {
                      userId: 'usr-b1',
                      newLeadsInPeriod: 5,
                      contactedNewLeads: 2,
                    },
                    {
                      userId: 'usr-b2',
                      newLeadsInPeriod: 3,
                      contactedNewLeads: 1,
                    },
                    // Team row from the () grouping set: one lead moved b1 -> b2, so 7 not 8
                    { userId: null, newLeadsInPeriod: 7, contactedNewLeads: 3 },
                  ]);
                }
                if (sql.includes('follow_ups')) {
                  return Promise.resolve([{ userId: 'usr-b1', count: 1 }]);
                }
                return Promise.resolve([
                  { userId: 'usr-b1', openItems: 2, overdueItems: 1 },
                ]);
              }),
          };
          return callback(mockTx);
        });

      const result = await service.getTeamDashboard(
        'tl-1',
        DashboardPeriod.WEEK,
        refDate,
      );

      expect(result.members[0].contactedRate).toBe(0.4);
      expect(result.members[1].contactedRate).toBe(0.33);
      expect(result.members[1].member.isActive).toBe(false);
      expect(result.totals.newLeadsInPeriod).toBe(7);
      expect(result.totals.contactedRate).toBe(0.43);
      expect(result.totals.commission).toBe('30000.30');
    });
  });
});
