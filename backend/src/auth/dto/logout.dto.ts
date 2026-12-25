import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class LogoutDto {
  @ApiProperty({
    description: 'Raw refresh token to revoke alongside its token family',
    example: 'dGhpcy1pcy1hLXNhbXBsZS1yZWZyZXNoLXRva2Vu',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
