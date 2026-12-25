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
import { LeadDetailDto } from '../leads/dto/lead-detail.dto';
import { AiSuggestionsService } from './ai-suggestions.service';
import {
  AiSuggestionAnalysisDto,
  DismissAiSuggestionResponseDto,
} from './dto/ai-suggestion.dto';
import { ApplyAiSuggestionsDto } from './dto/apply-ai-suggestions.dto';
import { ListAiSuggestionsQueryDto } from './dto/list-ai-suggestions-query.dto';

@ApiTags('AI Suggestions')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('leads')
export class AiSuggestionsController {
  constructor(private readonly aiSuggestionsService: AiSuggestionsService) {}

  @Get(':id/ai-suggestions')
  @ApiOperation({
    summary:
      'List unresolved AI suggestions from completed inbound WhatsApp analyses (assignee or team leader)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: [AiSuggestionAnalysisDto],
    description:
      'Unresolved completed analyses ordered newest first (max 20); with includeResolved, resolved ones too',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead not found or caller unauthorized',
  })
  async listSuggestions(
    @Param('id', ParseCuidPipe) id: string,
    @Query() query: ListAiSuggestionsQueryDto,
    @CurrentUser() user: User,
  ): Promise<AiSuggestionAnalysisDto[]> {
    return this.aiSuggestionsService.listSuggestions(
      id,
      user,
      query.includeResolved ?? false,
    );
  }

  @Post(':id/ai-suggestions/:analysisId/apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Apply selected AI suggestion fields to a lead and mark the analysis resolved (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiParam({
    name: 'analysisId',
    description: 'Message analysis unique identifier (CUID)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: LeadDetailDto,
    description: 'Updated lead details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request body, CUID, or lead validation failure',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or completed analysis not found, or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'Analysis abstained, already resolved, or requested field has no suggestion',
  })
  async applySuggestions(
    @Param('id', ParseCuidPipe) id: string,
    @Param('analysisId', ParseCuidPipe) analysisId: string,
    @Body() dto: ApplyAiSuggestionsDto,
    @CurrentUser() user: User,
  ): Promise<LeadDetailDto> {
    return this.aiSuggestionsService.applySuggestions(id, analysisId, dto, user);
  }

  @Post(':id/ai-suggestions/:analysisId/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Dismiss an unresolved AI analysis (including abstained ones needing review) without changing lead fields (assignee only)',
  })
  @ApiParam({ name: 'id', description: 'Lead unique identifier (CUID)' })
  @ApiParam({
    name: 'analysisId',
    description: 'Message analysis unique identifier (CUID)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: DismissAiSuggestionResponseDto,
    description: 'Analysis marked as resolved',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid CUID format',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Lead or completed analysis not found, or caller is not assignee',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Analysis suggestions have already been resolved',
  })
  async dismissSuggestions(
    @Param('id', ParseCuidPipe) id: string,
    @Param('analysisId', ParseCuidPipe) analysisId: string,
    @CurrentUser() user: User,
  ): Promise<DismissAiSuggestionResponseDto> {
    return this.aiSuggestionsService.dismissSuggestions(id, analysisId, user);
  }
}
