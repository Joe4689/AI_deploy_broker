import { ApiProperty } from '@nestjs/swagger';
import { ContractDocumentStatus } from '@prisma/client';

export class DocumentUploaderDto {
  @ApiProperty({ example: 'usr-cairo-broker-1' })
  id!: string;

  @ApiProperty({ example: 'Amr Hassan' })
  fullName!: string;
}

export class ContractDocumentDto {
  @ApiProperty({ example: 'cldoc00000000000000000001' })
  id!: string;

  @ApiProperty({ example: 'clh1cairodeal000000000001' })
  dealId!: string;

  @ApiProperty({ example: 'signed-contract-unit-102.pdf' })
  fileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  contentType!: string;

  @ApiProperty({ example: 1048576 })
  sizeBytes!: number;

  @ApiProperty({
    enum: ContractDocumentStatus,
    example: ContractDocumentStatus.UPLOADED,
  })
  status!: ContractDocumentStatus;

  @ApiProperty({ example: '2026-10-24T10:02:00.000Z', nullable: true })
  uploadedAt!: Date | null;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ type: DocumentUploaderDto })
  uploadedBy!: DocumentUploaderDto;
}
