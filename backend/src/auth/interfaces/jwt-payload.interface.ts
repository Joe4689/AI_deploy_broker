import { Role } from '@prisma/client';

export interface JwtPayload {
  sub: string;
  brokerageId: string;
  role: Role;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}
