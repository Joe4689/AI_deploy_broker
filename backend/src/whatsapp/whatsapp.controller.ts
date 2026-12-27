import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Optional,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import {
  LinkWhatsappSenderDto,
  SimulatedMessageDto,
  WhatsappConnectionDto,
  WhatsappSenderDto,
} from './dto/whatsapp.dto';
import { SimulatedProvider } from './providers/simulated.provider';
import { WhatsappProvider } from './providers/whatsapp-provider';
import { makeBeep } from './simulated-voice';
import { VoiceNotesService } from './voice/voice-notes.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappInboxService } from './whatsapp-inbox.service';

@ApiTags('WhatsApp')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller()
export class WhatsappController {
  constructor(
    private readonly connections: WhatsappConnectionsService,
    private readonly inbox: WhatsappInboxService,
    private readonly voiceNotes: VoiceNotesService,
    @Optional() private readonly provider?: WhatsappProvider,
  ) {}

  @Get('whatsapp/connection')
  @ApiOperation({ summary: "The state of the caller's own WhatsApp number" })
  @ApiResponse({ status: HttpStatus.OK, type: WhatsappConnectionDto })
  getConnection(@CurrentUser() user: User): WhatsappConnectionDto {
    return this.connections.get(user);
  }

  @Post('whatsapp/connection')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Start linking a number. The QR code and each new state come as live events of type "whatsapp"',
  })
  @ApiResponse({ status: HttpStatus.ACCEPTED, type: WhatsappConnectionDto })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'No WHATSAPP_PROVIDER (code: WHATSAPP_NOT_CONFIGURED)',
  })
  connect(@CurrentUser() user: User): WhatsappConnectionDto {
    return this.connections.connect(user);
  }

  @Delete('whatsapp/connection')
  @ApiOperation({
    summary: 'Unlink the number, and delete its login from this server',
  })
  @ApiResponse({ status: HttpStatus.OK, type: WhatsappConnectionDto })
  async disconnect(@CurrentUser() user: User): Promise<WhatsappConnectionDto> {
    return this.connections.disconnect(user);
  }

  @Get('whatsapp/senders')
  @ApiOperation({
    summary:
      'People whose number WhatsApp hides, waiting to be matched to a lead',
  })
  @ApiResponse({ status: HttpStatus.OK, type: [WhatsappSenderDto] })
  async listSenders(@CurrentUser() user: User): Promise<WhatsappSenderDto[]> {
    return this.inbox.listSenders(user);
  }

  @Post('whatsapp/senders/:id/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Say which of the caller's leads this is. Messages since the server started are saved now",
  })
  async linkSender(
    @Param('id', ParseCuidPipe) id: string,
    @Body() { leadId }: LinkWhatsappSenderDto,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.inbox.linkSender(id, leadId, user);
  }

  @Post('whatsapp/senders/:id/ignore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Not a client: never save or show them again' })
  async ignoreSender(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.inbox.ignoreSender(id, user);
  }

  @Get('leads/:id/voice-notes/:activityId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'The sound of a voice note (assignee or team leader)',
  })
  async getVoiceNote(
    @Param('id', ParseCuidPipe) id: string,
    @Param('activityId', ParseCuidPipe) activityId: string,
    @CurrentUser() user: User,
  ): Promise<StreamableFile> {
    const { audio, mimeType } = await this.voiceNotes.getAudio(
      id,
      activityId,
      user,
    );
    return new StreamableFile(audio, {
      // The type comes from the sender's phone, so it must not become a web page here
      type: mimeType.startsWith('audio/')
        ? mimeType
        : 'application/octet-stream',
      length: audio.length,
    });
  }

  @Post('whatsapp/simulated/scan')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Only with WHATSAPP_PROVIDER=simulated: "scan" the QR code',
  })
  simulateScan(@CurrentUser() user: User): void {
    if (!this.simulated().scan(user.id)) {
      throw new ConflictException('Connect WhatsApp first');
    }
  }

  @Post('whatsapp/simulated/messages')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Only with WHATSAPP_PROVIDER=simulated: a message "arrives"',
  })
  simulateMessage(
    @Body() dto: SimulatedMessageDto,
    @CurrentUser() user: User,
  ): { id: string } {
    const provider = this.simulated();
    const { text, voiceSeconds } = dto;
    if (!text && !voiceSeconds) {
      throw new BadRequestException('Send text or voiceSeconds');
    }
    const id = dto.id ?? randomUUID();
    const isOpen = provider.deliver(user.id, {
      id,
      fromMe: dto.fromMe ?? false,
      client: {
        phone: dto.phone ?? null,
        hiddenId: dto.hiddenId ?? null,
        name: dto.name ?? null,
      },
      sentAt: new Date(),
      content: voiceSeconds
        ? {
            kind: 'voice',
            seconds: voiceSeconds,
            mimeType: 'audio/wav',
            download: () => Promise.resolve(makeBeep(voiceSeconds)),
          }
        : { kind: 'text', text: text! },
    });
    if (!isOpen) {
      throw new ConflictException('Connect WhatsApp first');
    }
    return { id };
  }

  private simulated(): SimulatedProvider {
    if (!(this.provider instanceof SimulatedProvider)) {
      throw new NotFoundException();
    }
    return this.provider;
  }
}
