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
import { CreatePropertyOptionDto } from './dto/create-property-option.dto';
import { GetPropertiesQueryDto } from './dto/get-properties-query.dto';
import { GetPropertyMatchesQueryDto } from './dto/get-property-matches-query.dto';
import { GetPropertyOptionsQueryDto } from './dto/get-property-options-query.dto';
import { PropertyDetailDto } from './dto/property-detail.dto';
import { PropertyListResponseDto } from './dto/property-list-response.dto';
import { PropertyMatchDto } from './dto/property-match.dto';
import { PropertyOptionDto } from './dto/property-option.dto';
import { SharePropertyOptionsResponseDto } from './dto/share-property-options-response.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';
import { PropertiesService } from './properties.service';

@ApiTags('Properties')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('properties')
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get()
  @ApiOperation({
    summary: 'Catalog search for caller brokerage',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PropertyListResponseDto,
    description: 'Paginated list of properties',
  })
  async getProperties(
    @Query() query: GetPropertiesQueryDto,
  ): Promise<PropertyListResponseDto> {
    return this.propertiesService.getProperties(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Retrieve property details by CUID',
  })
  @ApiParam({ name: 'id', description: 'Property CUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PropertyDetailDto,
    description: 'Property details with project information',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Property not found',
  })
  async getPropertyById(
    @Param('id', ParseCuidPipe) id: string,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.getPropertyById(id);
  }
}

@ApiTags('Properties')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadPropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get(':id/property-matches')
  @ApiOperation({
    summary: 'Ranked property matches for a lead (readable access)',
  })
  @ApiParam({ name: 'id', description: 'Lead CUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [PropertyMatchDto],
    description: 'Top scored property matches for lead',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or unauthorized',
  })
  async getPropertyMatches(
    @Param('id', ParseCuidPipe) id: string,
    @Query() query: GetPropertyMatchesQueryDto,
    @CurrentUser() user: User,
  ): Promise<PropertyMatchDto[]> {
    return this.propertiesService.getPropertyMatchesForLead(id, query, user);
  }

  @Post(':id/property-options')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Share property options with a lead (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead CUID' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: SharePropertyOptionsResponseDto,
    description: 'Property options shared successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input or property unavailable',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller is not assignee',
  })
  async sharePropertyOptions(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: CreatePropertyOptionDto,
    @CurrentUser() user: User,
  ): Promise<SharePropertyOptionsResponseDto> {
    return this.propertiesService.sharePropertyOptions(id, dto, user);
  }

  @Get(':id/property-options')
  @ApiOperation({
    summary: 'List property options shared with a lead (readable access)',
  })
  @ApiParam({ name: 'id', description: 'Lead CUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [PropertyOptionDto],
    description: 'List of shared options ordered by lastSentAt desc',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or unauthorized',
  })
  async getLeadPropertyOptions(
    @Param('id', ParseCuidPipe) id: string,
    @Query() query: GetPropertyOptionsQueryDto,
    @CurrentUser() user: User,
  ): Promise<PropertyOptionDto[]> {
    return this.propertiesService.getLeadPropertyOptions(id, query, user);
  }
}

@ApiTags('Properties')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('property-options')
export class PropertyOptionsController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Patch(':id/feedback')
  @ApiOperation({
    summary: "Record feedback on a property option (current assignee only)",
  })
  @ApiParam({ name: 'id', description: 'PropertyOption CUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PropertyOptionDto,
    description: 'Property option feedback updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid feedback or validation failure',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Property option not found or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Concurrent modification conflict',
  })
  async updateFeedback(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: UpdateFeedbackDto,
    @CurrentUser() user: User,
  ): Promise<PropertyOptionDto> {
    return this.propertiesService.updatePropertyOptionFeedback(id, dto, user);
  }
}
