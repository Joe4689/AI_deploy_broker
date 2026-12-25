import { ApiProperty } from '@nestjs/swagger';

export class UploadHeadersDto {
  @ApiProperty({ example: 'application/pdf' })
  'Content-Type'!: string;

  @ApiProperty({ example: 1048576 })
  'Content-Length'!: number;
}

export class UploadUrlResponseDto {
  @ApiProperty({ example: 'cldoc00000000000000000001' })
  documentId!: string;

  @ApiProperty({ example: 'https://storage.brokeriq.com/presigned-put-url' })
  uploadUrl!: string;

  @ApiProperty({ example: 'PUT' })
  method!: 'PUT';

  @ApiProperty({ type: UploadHeadersDto })
  headers!: UploadHeadersDto;

  @ApiProperty({ example: '2026-10-24T10:05:00.000Z' })
  expiresAt!: Date;
}
