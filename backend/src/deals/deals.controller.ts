import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { DealsService } from './deals.service';
import { ContractDocumentDto } from './dto/contract-document.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { DealDto } from './dto/deal.dto';
import { GetMyDealsResponseDto } from './dto/deal-list-item.dto';
import { DownloadUrlResponseDto } from './dto/download-url-response.dto';
import { GetMyDealsQueryDto } from './dto/get-my-deals-query.dto';
import { UploadUrlRequestDto } from './dto/upload-url-request.dto';
import { UploadUrlResponseDto } from './dto/upload-url-response.dto';

@ApiTags('Deals')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadDealsController {
  constructor(private readonly dealsService: DealsService) {}

  @Post(':id/deal')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Close a deal for a lead on an accepted offer (assignee only; moves lead to WON)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: DealDto,
    description: 'Deal successfully closed',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Lead is not in NEGOTIATION, or offer is not ACCEPTED / does not belong to lead',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or offer not found, or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'A deal has already been closed for this lead or offer',
  })
  async createDeal(
    @Param('id', ParseCuidPipe) leadId: string,
    @Body() dto: CreateDealDto,
    @CurrentUser() user: User,
  ): Promise<DealDto> {
    return this.dealsService.createDeal(leadId, dto, user);
  }

  @Get(':id/deal')
  @ApiOperation({
    summary: 'Get the closed deal for a lead (readable by assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: DealDto,
    description: 'Deal details with documents summary',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or deal not found or inaccessible to caller',
  })
  async getDealByLead(
    @Param('id', ParseCuidPipe) leadId: string,
    @CurrentUser() user: User,
  ): Promise<DealDto> {
    return this.dealsService.getDealByLeadId(leadId, user);
  }
}

@ApiTags('Deals')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('deals')
export class DealsController {
  constructor(private readonly dealsService: DealsService) {}

  @Get('my')
  @ApiOperation({
    summary:
      'List closed deals where caller is the closer, newest first, with summary totals',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: GetMyDealsResponseDto,
    description: 'Paginated list of deals closed by caller with totals',
  })
  async getMyDeals(
    @Query() query: GetMyDealsQueryDto,
    @CurrentUser() user: User,
  ): Promise<GetMyDealsResponseDto> {
    return this.dealsService.getMyDeals(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get deal details by ID (readable by closer, assignee, or their team leader)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: DealDto,
    description: 'Deal details with documents summary',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal not found or inaccessible to caller',
  })
  async getDealById(
    @Param('id', ParseCuidPipe) dealId: string,
    @CurrentUser() user: User,
  ): Promise<DealDto> {
    return this.dealsService.getDealById(dealId, user);
  }

  @Post(':id/documents/upload-url')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Generate a presigned PUT URL for uploading a contract document (closer only)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: UploadUrlResponseDto,
    description: 'Presigned upload URL with required signed headers',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Limit exceeded (max 20 documents, max 5 pending) or invalid input',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal not found or caller is not closer',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'File storage is not configured',
  })
  async getUploadUrl(
    @Param('id', ParseCuidPipe) dealId: string,
    @Body() dto: UploadUrlRequestDto,
    @CurrentUser() user: User,
  ): Promise<UploadUrlResponseDto> {
    return this.dealsService.getUploadUrl(dealId, dto, user);
  }

  @Post(':id/documents/:documentId/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirm document upload completion and verify file signatures (uploader only)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiParam({ name: 'documentId', description: 'Document unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ContractDocumentDto,
    description: 'Document confirmed and moved to UPLOADED status',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Not uploaded yet, or magic bytes / size / type mismatch (the object is deleted, the document stays pending)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal/document not found or caller is not uploader',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Document status concurrently modified',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'File storage is not configured',
  })
  async confirmUpload(
    @Param('id', ParseCuidPipe) dealId: string,
    @Param('documentId', ParseCuidPipe) documentId: string,
    @CurrentUser() user: User,
  ): Promise<ContractDocumentDto> {
    return this.dealsService.confirmUpload(dealId, documentId, user);
  }

  @Get(':id/documents')
  @ApiOperation({
    summary: 'List contract documents for a deal (readable)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [ContractDocumentDto],
    description: 'List of contract documents (no storageKey in response)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal not found or inaccessible to caller',
  })
  async listDocuments(
    @Param('id', ParseCuidPipe) dealId: string,
    @CurrentUser() user: User,
  ): Promise<ContractDocumentDto[]> {
    return this.dealsService.listDocuments(dealId, user);
  }

  @Get(':id/documents/:documentId/download-url')
  @ApiOperation({
    summary:
      'Generate a presigned GET URL for downloading a contract document (readable; UPLOADED only)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiParam({ name: 'documentId', description: 'Document unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: DownloadUrlResponseDto,
    description: 'Presigned download URL valid for 5 minutes',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Document is not in UPLOADED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal/document not found or inaccessible',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'File storage is not configured',
  })
  async getDownloadUrl(
    @Param('id', ParseCuidPipe) dealId: string,
    @Param('documentId', ParseCuidPipe) documentId: string,
    @CurrentUser() user: User,
  ): Promise<DownloadUrlResponseDto> {
    return this.dealsService.getDownloadUrl(dealId, documentId, user);
  }

  @Delete(':id/documents/:documentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete a contract document from storage and DB (uploader only; pending anytime, or uploaded within 24h)',
  })
  @ApiParam({ name: 'id', description: 'Deal unique identifier (CUID)' })
  @ApiParam({ name: 'documentId', description: 'Document unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Document deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Uploaded document exceeds 24-hour deletion window',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Deal/document not found or caller is not uploader',
  })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'Storage provider failed to delete file; DB record preserved',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'File storage is not configured',
  })
  async deleteDocument(
    @Param('id', ParseCuidPipe) dealId: string,
    @Param('documentId', ParseCuidPipe) documentId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    return this.dealsService.deleteDocument(dealId, documentId, user);
  }
}
