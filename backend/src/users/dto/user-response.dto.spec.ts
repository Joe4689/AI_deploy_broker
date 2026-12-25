import { Role, Seniority, User } from '@prisma/client';
import { UserResponseDto } from './user-response.dto';

describe('UserResponseDto', () => {
  it('should expose only allowed fields and exclude sensitive fields', () => {
    const rawUser: User = {
      id: 'usr-123',
      email: 'test@brokeriq.com',
      fullName: 'Test User',
      phone: '+201012345678',
      role: Role.BROKER,
      seniority: Seniority.SENIOR,
      teamId: 'team-123',
      brokerageId: 'brk-123',
      passwordHash: 'secret-hash',
      isActive: true,
      failedLoginCount: 3,
      lockedUntil: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const dto = UserResponseDto.fromUser(rawUser);

    expect(dto).toEqual({
      id: 'usr-123',
      email: 'test@brokeriq.com',
      fullName: 'Test User',
      phone: '+201012345678',
      role: Role.BROKER,
      seniority: Seniority.SENIOR,
      teamId: 'team-123',
      brokerageId: 'brk-123',
    });

    const dtoRecord = dto as unknown as Record<string, unknown>;
    expect(dtoRecord.passwordHash).toBeUndefined();
    expect(dtoRecord.isActive).toBeUndefined();
    expect(dtoRecord.failedLoginCount).toBeUndefined();
    expect(dtoRecord.lockedUntil).toBeUndefined();
    expect(dtoRecord.createdAt).toBeUndefined();
    expect(dtoRecord.updatedAt).toBeUndefined();
  });

  it('should handle nullable phone and teamId fields properly', () => {
    const rawUser: Partial<User> = {
      id: 'usr-456',
      email: 'nophone@brokeriq.com',
      fullName: 'No Phone User',
      phone: null,
      role: Role.SALES_MANAGER,
      seniority: Seniority.MID,
      teamId: null,
      brokerageId: 'brk-456',
    };

    const dto = UserResponseDto.fromUser(rawUser);

    expect(dto.phone).toBeNull();
    expect(dto.teamId).toBeNull();
  });
});
