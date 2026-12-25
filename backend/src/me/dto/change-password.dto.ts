import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    description: 'Current password for verification',
    example: 'OldPass1234!',
  })
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty({
    description:
      'New password (10..128 chars, at least 1 letter and 1 digit, != currentPassword, no email local part)',
    example: 'NewSecurePass987!',
  })
  @IsString()
  @IsNotEmpty()
  newPassword!: string;
}
