import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { AiCostsService } from './ai-costs.service';
import { AiCostsDto, GetAiCostsQueryDto } from './dto/ai-costs.dto';

@ApiTags('AI costs')
@ApiBearerAuth()
@Controller('ai-costs')
export class AiCostsController {
  constructor(private readonly aiCostsService: AiCostsService) {}

  @Get()
  @Roles(Role.TEAM_LEADER)
  @ApiOperation({
    summary: "What the brokerage's calls to paid AI models cost in a period",
  })
  @ApiResponse({ status: HttpStatus.OK, type: AiCostsDto })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'A date is missing or wrong, or from is after to',
  })
  async getCosts(@Query() query: GetAiCostsQueryDto): Promise<AiCostsDto> {
    return this.aiCostsService.getCosts(query);
  }
}
