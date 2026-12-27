import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
import {
  CreateNoteTagDto,
  DescribeTagDto,
  NoteTagDto,
  NoteTagsDto,
  ReviewNoteTagDto,
  TagMatchDto,
} from './dto/note-tag.dto';
import { NoteTagsService } from './note-tags.service';

@ApiTags('Lead scoring')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('note-tags')
export class NoteTagsController {
  constructor(private readonly noteTagsService: NoteTagsService) {}

  @Get()
  @ApiOperation({ summary: "The tags the caller's notes can have" })
  @ApiResponse({ status: HttpStatus.OK, type: NoteTagsDto })
  async list(@CurrentUser() user: User): Promise<NoteTagsDto> {
    return this.noteTagsService.list(user);
  }

  @Post('match')
  @HttpCode(HttpStatus.OK)
  // Each call can ask a paid model
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Find what a new tag counts as, before it is saved',
  })
  @ApiResponse({ status: HttpStatus.OK, type: TagMatchDto })
  async match(
    @Body() dto: DescribeTagDto,
    @CurrentUser() user: User,
  ): Promise<TagMatchDto> {
    return this.noteTagsService.match(user, dto);
  }

  @Post()
  @ApiOperation({
    summary:
      'Add a tag for the team. With own points it waits for the team leader',
  })
  @ApiResponse({ status: HttpStatus.CREATED, type: NoteTagDto })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'The team already has this name (code: TAG_EXISTS)',
  })
  async create(
    @Body() dto: CreateNoteTagDto,
    @CurrentUser() user: User,
  ): Promise<NoteTagDto> {
    return this.noteTagsService.create(user, dto);
  }

  @Patch(':id')
  @Roles(Role.TEAM_LEADER)
  @ApiOperation({ summary: "Approve, change or reject one of the team's tags" })
  @ApiParam({ name: 'id', description: 'Tag unique identifier (CUID)' })
  @ApiResponse({ status: HttpStatus.OK, type: NoteTagDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  async review(
    @Param('id', ParseCuidPipe) id: string,
    @Body() dto: ReviewNoteTagDto,
    @CurrentUser() user: User,
  ): Promise<NoteTagDto> {
    return this.noteTagsService.review(user, id, dto);
  }

  @Delete(':id')
  @Roles(Role.TEAM_LEADER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Remove one of the team's tags" })
  @ApiParam({ name: 'id', description: 'Tag unique identifier (CUID)' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  async remove(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    return this.noteTagsService.remove(user, id);
  }
}
