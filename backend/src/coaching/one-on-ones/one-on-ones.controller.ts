import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Res,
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
import type { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../../common/pipes/parse-cuid.pipe';
import { ParseUserIdPipe } from '../../common/pipes/parse-user-id.pipe';
import { AddAgendaItemDto } from './dto/add-agenda-item.dto';
import { OneOnOneAgendaItemDto, OneOnOneDto } from './dto/one-on-one.dto';
import { PlanOneOnOneDto } from './dto/plan-one-on-one.dto';
import { ToggleAgendaItemDto } from './dto/toggle-agenda-item.dto';
import { OneOnOnesService } from './one-on-ones.service';

@ApiTags('Team Coaching')
@ApiBearerAuth()
@Roles(Role.TEAM_LEADER)
@Controller('team')
export class OneOnOnesController {
  constructor(private readonly oneOnOnesService: OneOnOnesService) {}

  @Get('members/:userId/one-on-one')
  @ApiOperation({
    summary:
      'Retrieve the newest planned 1:1 and agenda for a team member, or null if none exists',
  })
  @ApiParam({ name: 'userId', description: 'Team member user ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OneOnOneDto,
    description: 'Latest 1:1 with agenda items, or null when none planned',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User is not a member of caller’s team (or is caller)',
  })
  async getOneOnOne(
    @Param('userId', ParseUserIdPipe) userId: string,
    @CurrentUser() user: User,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.oneOnOnesService.getOneOnOne(user, userId);
    res.status(HttpStatus.OK).json(result);
  }

  @Put('members/:userId/one-on-one')
  @ApiOperation({
    summary:
      'Plan or reschedule a 1:1 for an active team member (copies undone agenda items when creating a new one)',
  })
  @ApiParam({ name: 'userId', description: 'Active team member user ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OneOnOneDto,
    description: 'Planned or rescheduled 1:1',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid scheduledAt (past or > 90 days) or durationMin',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User is not an active member of caller’s team (or is caller)',
  })
  async planOneOnOne(
    @Param('userId', ParseUserIdPipe) userId: string,
    @Body() dto: PlanOneOnOneDto,
    @CurrentUser() user: User,
  ): Promise<OneOnOneDto> {
    return this.oneOnOnesService.planOneOnOne(user, userId, dto);
  }

  @Post('members/:userId/one-on-one/agenda')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Add an agenda item (max 30) to the team member’s newest 1:1',
  })
  @ApiParam({ name: 'userId', description: 'Active team member user ID' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: OneOnOneAgendaItemDto,
    description: 'Agenda item created',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid agenda text or 30-item limit reached',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Active team member or 1:1 not found',
  })
  async addAgendaItem(
    @Param('userId', ParseUserIdPipe) userId: string,
    @Body() dto: AddAgendaItemDto,
    @CurrentUser() user: User,
  ): Promise<OneOnOneAgendaItemDto> {
    return this.oneOnOnesService.addAgendaItem(user, userId, dto);
  }

  @Patch('one-on-one/agenda/:itemId')
  @ApiOperation({
    summary: 'Toggle the done state of a 1:1 agenda item authored by caller',
  })
  @ApiParam({ name: 'itemId', description: 'Agenda item ID (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OneOnOneAgendaItemDto,
    description: 'Updated agenda item',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Agenda item not found or does not belong to caller’s 1:1',
  })
  async toggleAgendaItem(
    @Param('itemId', ParseCuidPipe) itemId: string,
    @Body() dto: ToggleAgendaItemDto,
    @CurrentUser() user: User,
  ): Promise<OneOnOneAgendaItemDto> {
    return this.oneOnOnesService.toggleAgendaItem(user, itemId, dto);
  }
}
