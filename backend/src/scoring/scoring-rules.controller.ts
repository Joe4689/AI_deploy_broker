import { Body, Controller, Get, HttpStatus, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { SaveScoringRulesDto, ScoringRulesDto } from './dto/scoring-rules.dto';
import { ScoringRulesService } from './scoring-rules.service';

@ApiTags('Lead scoring')
@ApiBearerAuth()
@Controller('scoring-rules')
export class ScoringRulesController {
  constructor(private readonly scoringRulesService: ScoringRulesService) {}

  @Get()
  @Roles(Role.BROKER, Role.TEAM_LEADER)
  @ApiOperation({ summary: "Read the points that score the caller's team" })
  @ApiResponse({ status: HttpStatus.OK, type: ScoringRulesDto })
  async getRules(@CurrentUser() user: User): Promise<ScoringRulesDto> {
    return this.scoringRulesService.getRules(user);
  }

  @Put()
  @Roles(Role.TEAM_LEADER)
  @ApiOperation({
    summary: "Save new points for the caller's team, used from the next run",
  })
  @ApiResponse({ status: HttpStatus.OK, type: ScoringRulesDto })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'A value is missing, unknown or out of range',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The caller leads no team',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Someone else saved first (code: RULES_CHANGED)',
  })
  async saveRules(
    @Body() dto: SaveScoringRulesDto,
    @CurrentUser() user: User,
  ): Promise<ScoringRulesDto> {
    return this.scoringRulesService.saveRules(user, dto);
  }
}
