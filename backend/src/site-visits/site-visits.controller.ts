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
import { CancelSiteVisitDto } from './dto/cancel-site-visit.dto';
import { CompleteSiteVisitDto } from './dto/complete-site-visit.dto';
import { CreateSiteVisitDto } from './dto/create-site-visit.dto';
import { GetLeadSiteVisitsQueryDto } from './dto/get-lead-site-visits-query.dto';
import { GetSiteVisitsAgendaQueryDto } from './dto/get-site-visits-agenda-query.dto';
import { NoShowSiteVisitDto } from './dto/no-show-site-visit.dto';
import {
  SiteVisitAgendaResponseDto,
  SiteVisitDto,
} from './dto/site-visit.dto';
import { UpdateSiteVisitDto } from './dto/update-site-visit.dto';
import { SiteVisitsService } from './site-visits.service';

@ApiTags('Site Visits')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadSiteVisitsController {
  constructor(private readonly siteVisitsService: SiteVisitsService) {}

  @Post(':id/site-visits')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Schedule a site visit for a lead (assignee only; serializes broker overlap check)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: SiteVisitDto,
    description: 'Site visit successfully scheduled',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or property does not belong to project',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or project not found, or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Broker has an overlapping scheduled visit',
  })
  async createSiteVisit(
    @Param('id', ParseCuidPipe) leadId: string,
    @Body() dto: CreateSiteVisitDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto> {
    return this.siteVisitsService.createSiteVisit(leadId, dto, user);
  }

  @Get(':id/site-visits')
  @ApiOperation({
    summary:
      'List site visits for a lead, newest scheduledAt first (readable by assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [SiteVisitDto],
    description: 'List of site visits for the lead',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or inaccessible to caller',
  })
  async getLeadSiteVisits(
    @Param('id', ParseCuidPipe) leadId: string,
    @Query() query: GetLeadSiteVisitsQueryDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto[]> {
    return this.siteVisitsService.getLeadSiteVisits(leadId, query, user);
  }
}

@ApiTags('Site Visits')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('site-visits')
export class SiteVisitsController {
  constructor(private readonly siteVisitsService: SiteVisitsService) {}

  @Get('my')
  @ApiOperation({
    summary:
      "Retrieve caller's site visits agenda with Cairo day bounds range filters",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: SiteVisitAgendaResponseDto,
    description: 'Paginated site visits agenda items',
  })
  async getMyAgenda(
    @Query() query: GetSiteVisitsAgendaQueryDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitAgendaResponseDto> {
    return this.siteVisitsService.getMyAgenda(query, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Reschedule/edit a site visit (owner and current lead assignee; SCHEDULED only)',
  })
  @ApiParam({ name: 'id', description: 'Site visit unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: SiteVisitDto,
    description: 'Updated site visit details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or visit is not in SCHEDULED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Site visit not found or caller not owner/assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Broker has an overlapping scheduled visit',
  })
  async updateSiteVisit(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: UpdateSiteVisitDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto> {
    return this.siteVisitsService.updateSiteVisit(id, dto, user);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Mark a scheduled site visit as COMPLETED (owner and current assignee only; scheduledAt <= now + 30 min)',
  })
  @ApiParam({ name: 'id', description: 'Site visit unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: SiteVisitDto,
    description: 'Completed site visit details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Visit not SCHEDULED or time window not reached',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Site visit not found or caller not owner/assignee',
  })
  async completeSiteVisit(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CompleteSiteVisitDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto> {
    return this.siteVisitsService.completeSiteVisit(id, dto, user);
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Mark a scheduled site visit as NO_SHOW (owner and current assignee only; scheduledAt <= now + 30 min)',
  })
  @ApiParam({ name: 'id', description: 'Site visit unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: SiteVisitDto,
    description: 'Site visit marked as no-show',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Visit not SCHEDULED or time window not reached',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Site visit not found or caller not owner/assignee',
  })
  async noShowSiteVisit(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: NoShowSiteVisitDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto> {
    return this.siteVisitsService.noShowSiteVisit(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cancel a scheduled site visit (owner and current assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Site visit unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: SiteVisitDto,
    description: 'Cancelled site visit details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Visit not in SCHEDULED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Site visit not found or caller not owner/assignee',
  })
  async cancelSiteVisit(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CancelSiteVisitDto,
    @CurrentUser() user: User,
  ): Promise<SiteVisitDto> {
    return this.siteVisitsService.cancelSiteVisit(id, dto, user);
  }
}
