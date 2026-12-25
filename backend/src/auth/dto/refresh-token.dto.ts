import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Raw refresh token returned from login or previous refresh',
    example: 'dGhpcy1pcy1hLXNhbXBsZS1yZWZyZXNoLXRva2Vu',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
