import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { FieldCryptoService } from '../../crypto/field-crypto.service';

export class UpdateProfileDto {
  @ApiPropertyOptional({
    minLength: 2,
    maxLength: 100,
    description:
      'Full name (2..100 characters, trimmed, no control characters)',
    example: 'Ahmed Hassan',
  })
  // Optional, but not nullable: fullName is a required column (null must be a 400, not a 500)
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  @NoControlCharacters()
  fullName?: string;

  @ApiPropertyOptional({
    description:
      'Egyptian mobile phone number (normalized with FieldCryptoService.normalizePhone to +201[0125]XXXXXXXX)',
    example: '+201012345678',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    return FieldCryptoService.normalizePhone(value);
  })
  @Matches(/^\+201[0125]\d{8}$/, {
    message:
      'phone must end up as a valid Egyptian mobile number (+201[0125]XXXXXXXX)',
  })
  phone?: string;
}
