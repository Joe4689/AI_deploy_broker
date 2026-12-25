import { Injectable } from '@nestjs/common';
import { ContractDocument, User } from '@prisma/client';
import { ContractDocumentDto } from '../dto/contract-document.dto';

export type ContractDocumentWithUploader = ContractDocument & {
  uploadedBy: Pick<User, 'id' | 'fullName'>;
};

@Injectable()
export class ContractDocumentMapper {
  toDto(document: ContractDocumentWithUploader): ContractDocumentDto {
    return {
      id: document.id,
      dealId: document.dealId,
      fileName: document.fileName,
      contentType: document.contentType,
      sizeBytes: document.sizeBytes,
      status: document.status,
      uploadedAt: document.uploadedAt,
      createdAt: document.createdAt,
      uploadedBy: {
        id: document.uploadedBy.id,
        fullName: document.uploadedBy.fullName,
      },
    };
  }
}
