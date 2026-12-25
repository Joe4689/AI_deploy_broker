import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ALLOWED_CONTENT_TYPES } from '../utils/magic-number.util';
import type { AllowedContentType } from '../utils/magic-number.util';

export class UploadUrlRequestDto {
  @ApiProperty({
    description: 'Original file name of the contract document scan/photo (1..120 characters)',
    example: 'signed-contract-unit-102.pdf',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fileName!: string;

  @ApiProperty({
    description: 'MIME content type of the uploaded file',
    enum: ALLOWED_CONTENT_TYPES,
    example: 'application/pdf',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(ALLOWED_CONTENT_TYPES, {
    message: 'contentType must be one of: application/pdf, image/jpeg, image/png',
  })
  contentType!: AllowedContentType;

  @ApiProperty({
    description: 'File size in bytes (1 byte to 10 MB = 10,485,760 bytes)',
    example: 1048576,
  })
  @IsInt()
  @Min(1, { message: 'sizeBytes must be at least 1 byte' })
  @Max(10_485_760, { message: 'sizeBytes cannot exceed 10 MB (10,485,760 bytes)' })
  sizeBytes!: number;
}
