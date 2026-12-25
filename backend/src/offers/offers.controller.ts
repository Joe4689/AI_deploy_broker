import {
  Body,
  Controller,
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
import { ClientResponseDto } from './dto/client-response.dto';
import { CreateOfferDto } from './dto/create-offer.dto';
import { GetLeadOffersQueryDto } from './dto/get-lead-offers-query.dto';
import { OfferDto } from './dto/offer.dto';
import { WithdrawOfferDto } from './dto/withdraw-offer.dto';
import { OffersService } from './offers.service';

@ApiTags('Offers')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class LeadOffersController {
  constructor(private readonly offersService: OffersService) {}

  @Post(':id/offers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a negotiation offer version for a lead (assignee only; moves active lead to NEGOTIATION)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: OfferDto,
    description: 'Offer successfully created',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failure or lead is in WON/LOST status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or property not found, or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Lead already has an accepted offer',
  })
  async createOffer(
    @Param('id', ParseCuidPipe) leadId: string,
    @Body() dto: CreateOfferDto,
    @CurrentUser() user: User,
  ): Promise<OfferDto> {
    return this.offersService.createOffer(leadId, dto, user);
  }

  @Get(':id/offers')
  @ApiOperation({
    summary:
      'List offers for a lead, newest first (readable by assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [OfferDto],
    description: 'List of offers for the lead',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or inaccessible to caller',
  })
  async getLeadOffers(
    @Param('id', ParseCuidPipe) leadId: string,
    @Query() query: GetLeadOffersQueryDto,
    @CurrentUser() user: User,
  ): Promise<OfferDto[]> {
    return this.offersService.getLeadOffers(leadId, query, user);
  }
}

@ApiTags('Offers')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('offers')
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Retrieve offer details by id (readable via its lead)',
  })
  @ApiParam({ name: 'id', description: 'Offer unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OfferDto,
    description: 'Offer details',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Offer not found or inaccessible to caller',
  })
  async getOfferById(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<OfferDto> {
    return this.offersService.getOfferById(id, user);
  }

  @Post(':id/client-response')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Record client decision (ACCEPTED or REJECTED) on a proposed offer (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Offer unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OfferDto,
    description: 'Offer status updated with client response',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Offer is not in PROPOSED status or invalid response',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Offer not found or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'Offer was concurrently modified or another offer is already accepted',
  })
  async respondToOffer(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: ClientResponseDto,
    @CurrentUser() user: User,
  ): Promise<OfferDto> {
    return this.offersService.respondToOffer(id, dto, user);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Withdraw a proposed or accepted offer with reason (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Offer unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OfferDto,
    description: 'Offer successfully withdrawn',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Offer is not in PROPOSED or ACCEPTED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Offer not found or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Offer was concurrently modified by another request',
  })
  async withdrawOffer(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: WithdrawOfferDto,
    @CurrentUser() user: User,
  ): Promise<OfferDto> {
    return this.offersService.withdrawOffer(id, dto, user);
  }
}
