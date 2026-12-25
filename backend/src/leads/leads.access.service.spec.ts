import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LeadAccessService } from './leads.access.service';

describe('LeadAccessService (Unit)', () => {
  let service: LeadAccessService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      tenant: {
        lead: {
          findUnique: jest.fn(),
        },
        team: {
          findUnique: jest.fn(),
        },
      },
    };

    service = new LeadAccessService(mockPrisma as unknown as PrismaService);
  });

  describe('findReadable', () => {
    it('returns lead if caller is the assignee', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
        assignedTo: {
          id: 'user-broker-1',
          fullName: 'Broker 1',
          teamId: 'team-1',
        },
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);

      const result = await service.findReadable('lead-1', {
        id: 'user-broker-1',
        role: Role.BROKER,
        brokerageId: 'brk-1',
      });

      expect(result).toBe(lead);
    });

    it('returns lead if caller is a TEAM_LEADER and assignee belongs to their team', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
        assignedTo: {
          id: 'user-broker-1',
          fullName: 'Broker 1',
          teamId: 'team-cairo',
          team: { leaderId: 'user-leader-1' },
        },
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);

      const result = await service.findReadable('lead-1', {
        id: 'user-leader-1',
        role: Role.TEAM_LEADER,
        brokerageId: 'brk-1',
      });

      expect(result).toBe(lead);
      // The team's leader comes with the lead: no second query
      expect(mockPrisma.tenant.team.findUnique).not.toHaveBeenCalled();
    });

    it('throws 404 (NotFoundException) if caller is a broker assigned to another lead', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
        assignedTo: {
          id: 'user-broker-1',
          fullName: 'Broker 1',
          teamId: 'team-1',
        },
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);

      await expect(
        service.findReadable('lead-1', {
          id: 'user-broker-2',
          role: Role.BROKER,
          brokerageId: 'brk-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws 404 if caller is a TEAM_LEADER but lead is assigned to a broker NOT on their team', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-alex-broker',
        assignedTo: {
          id: 'user-alex-broker',
          fullName: 'Alex Broker',
          teamId: 'team-alex',
          team: { leaderId: 'user-alex-leader' },
        },
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);
      mockPrisma.tenant.team.findUnique.mockResolvedValue({ id: 'team-cairo' });

      await expect(
        service.findReadable('lead-1', {
          id: 'user-cairo-leader',
          role: Role.TEAM_LEADER,
          brokerageId: 'brk-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws 404 if lead is not found', async () => {
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(null);

      await expect(
        service.findReadable('non-existent-lead', {
          id: 'user-broker-1',
          role: Role.BROKER,
          brokerageId: 'brk-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findWritable', () => {
    it('returns lead if caller is the assignee', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);

      const result = await service.findWritable('lead-1', {
        id: 'user-broker-1',
        role: Role.BROKER,
        brokerageId: 'brk-1',
      });

      expect(result).toBe(lead);
    });

    it('throws 404 if caller is a TEAM_LEADER trying to write to a team member lead', async () => {
      const lead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
      };
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(lead);

      await expect(
        service.findWritable('lead-1', {
          id: 'user-leader-1',
          role: Role.TEAM_LEADER,
          brokerageId: 'brk-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws 404 if lead is not found', async () => {
      mockPrisma.tenant.lead.findUnique.mockResolvedValue(null);

      await expect(
        service.findWritable('non-existent', {
          id: 'user-broker-1',
          role: Role.BROKER,
          brokerageId: 'brk-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
