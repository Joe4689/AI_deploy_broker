import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RefreshResponseDto } from '../auth/dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { MeService } from './me.service';

@ApiTags('Me')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('me')
export class MeController {
  constructor(private readonly meService: MeService) {}

  @Get('profile')
  @ApiOperation({ summary: "Get the caller's own profile" })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ProfileResponseDto,
    description: 'Current user profile details',
  })
  async getProfile(@CurrentUser() user: User): Promise<ProfileResponseDto> {
    return this.meService.getProfile(user.id);
  }

  @Patch('profile')
  @ApiOperation({ summary: "Update the caller's own profile" })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ProfileResponseDto,
    description: 'Updated user profile details',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed or unpermitted field modified',
  })
  async updateProfile(
    @CurrentUser() user: User,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    return this.meService.updateProfile(user.id, dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Change password, revoke all refresh tokens, and return fresh tokens',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: RefreshResponseDto,
    description: 'Password changed successfully, fresh token pair issued',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Current password is incorrect, account is locked, or new password violates policy',
  })
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ): Promise<RefreshResponseDto> {
    return this.meService.changePassword(user, dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
