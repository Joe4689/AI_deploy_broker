import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto';

export class LoginResponseDto {
  @ApiProperty({ description: 'JWT access token (HS256)' })
  accessToken!: string;

  @ApiProperty({ description: 'Rotating refresh token (base64url)' })
  refreshToken!: string;

  @ApiProperty({
    description: 'Access token expiration time in seconds',
    example: 900,
  })
  expiresIn!: number;

  @ApiProperty({ type: () => UserResponseDto, description: 'User profile' })
  user!: UserResponseDto;
}

export class RefreshResponseDto {
  @ApiProperty({ description: 'New JWT access token (HS256)' })
  accessToken!: string;

  @ApiProperty({ description: 'New rotating refresh token (base64url)' })
  refreshToken!: string;

  @ApiProperty({
    description: 'Access token expiration time in seconds',
    example: 900,
  })
  expiresIn!: number;
}
