import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { ScoringRunDto } from './dto/scoring-run.dto';
import { ScoringRunsService } from './scoring-runs.service';

const MINUTE_MS = 60_000;
// The page asks every 3 seconds, and an office can share one address
const POLLING_LIMIT = { default: { limit: 600, ttl: MINUTE_MS } };

@ApiTags('Lead scoring')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('scoring-runs')
export class ScoringRunsController {
  constructor(private readonly scoringRunsService: ScoringRunsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 6, ttl: MINUTE_MS } })
  @ApiOperation({
    summary:
      "Read unread client messages, then score open leads: a broker's own, or a team leader's whole team's",
  })
  @ApiResponse({
    status: HttpStatus.ACCEPTED,
    type: ScoringRunDto,
    description: 'The run has started. Follow it with GET /scoring-runs/:id',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'A run already covers some of these leads (code: RUN_IN_PROGRESS, with runId)',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'More than 6 presses in a minute',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'M1 is not set up (code: AI_NOT_CONFIGURED)',
  })
  async start(@CurrentUser() user: User): Promise<ScoringRunDto> {
    return this.scoringRunsService.start(user);
  }

  @Get('latest')
  @Throttle(POLLING_LIMIT)
  @ApiOperation({
    summary: "The newest run that scored the caller's own leads",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ScoringRunDto,
    description: 'The run, or an empty body before the first one',
  })
  async getLatest(@CurrentUser() user: User): Promise<ScoringRunDto | null> {
    return this.scoringRunsService.getLatest(user);
  }

  @Get(':id')
  @Throttle(POLLING_LIMIT)
  @ApiOperation({ summary: 'Follow a run' })
  @ApiParam({ name: 'id', description: 'Run unique identifier (CUID)' })
  @ApiResponse({ status: HttpStatus.OK, type: ScoringRunDto })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No such run, or it covers nobody the caller may see',
  })
  async getRun(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<ScoringRunDto> {
    return this.scoringRunsService.getRun(id, user);
  }
}
