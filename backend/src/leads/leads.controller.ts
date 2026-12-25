import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
import { ChangeLeadStatusDto } from './dto/change-lead-status.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { GetMyLeadsQueryDto } from './dto/get-my-leads-query.dto';
import { LeadDetailDto } from './dto/lead-detail.dto';
import { LeadListResponseDto } from './dto/lead-list-response.dto';
import { LeadQueueSummaryDto } from './dto/lead-queue-summary.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { LeadsService } from './leads.service';

@ApiTags('Leads')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a new lead assigned manually to the caller (exempt from rotation)',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: LeadDetailDto,
    description: 'Created lead details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure, invalid phone, or invalid budget range',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Phone number already exists in the brokerage (code: DUPLICATE_PHONE)',
  })
  async createLead(
    @Body() dto: CreateLeadDto,
    @CurrentUser() user: User,
  ): Promise<LeadDetailDto> {
    return this.leadsService.createLead(dto, user);
  }

  @Get('my')
  @ApiOperation({
    summary: "Retrieve caller's lead queue with filtering, search, and pagination",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadListResponseDto,
    description: 'Paginated lead queue list',
  })
  async getMyLeads(
    @Query() query: GetMyLeadsQueryDto,
    @CurrentUser() user: User,
  ): Promise<LeadListResponseDto> {
    return this.leadsService.getMyLeads(query, user);
  }

  @Get('my/summary')
  @ApiOperation({
    summary: "Retrieve queue counters for caller's assigned leads",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadQueueSummaryDto,
    description: 'Summary counters by status and follow-up timing',
  })
  async getMyQueueSummary(
    @CurrentUser() user: User,
  ): Promise<LeadQueueSummaryDto> {
    return this.leadsService.getMyQueueSummary(user);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Retrieve lead details (assignee or team leader only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadDetailDto,
    description: 'Lead details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or unauthorized',
  })
  async getLeadById(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<LeadDetailDto> {
    return this.leadsService.getLeadById(id, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update lead fields (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadDetailDto,
    description: 'Updated lead details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or invalid budget range',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller is not assignee',
  })
  async updateLead(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user: User,
  ): Promise<LeadDetailDto> {
    return this.leadsService.updateLead(id, dto, user);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Transition lead pipeline status and record status change activity (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadDetailDto,
    description: 'Updated lead details after status transition',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid status transition or missing lostReason',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Concurrent modification conflict',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller is not assignee',
  })
  async changeLeadStatus(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: ChangeLeadStatusDto,
    @CurrentUser() user: User,
  ): Promise<LeadDetailDto> {
    return this.leadsService.changeLeadStatus(id, dto, user);
  }
}
