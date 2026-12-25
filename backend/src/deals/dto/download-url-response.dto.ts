import { ApiProperty } from '@nestjs/swagger';

export class DownloadUrlResponseDto {
  @ApiProperty({ example: 'https://storage.brokeriq.com/presigned-get-url' })
  url!: string;

  @ApiProperty({ example: '2026-10-24T10:05:00.000Z' })
  expiresAt!: Date;
}
