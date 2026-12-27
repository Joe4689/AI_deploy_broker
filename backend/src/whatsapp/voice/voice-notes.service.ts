import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ActivityDirection,
  TranscriptStatus,
  User,
  VoiceAudioStatus,
} from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import { LeadAccessService } from '../../leads/leads.access.service';
import { MessageAnalysisService } from '../../m1/message-analysis.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Transcriber } from './transcriber';

// About half an hour of a WhatsApp voice note
const MAX_BYTES = 8 * 1024 * 1024;

export interface SavedVoiceNote {
  activityId: string;
  leadId: string;
  brokerageId: string;
  mimeType: string;
}

@Injectable()
export class VoiceNotesService {
  private readonly logger = new Logger(VoiceNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FieldCryptoService,
    private readonly transcriber: Transcriber,
    private readonly messageAnalysisService: MessageAnalysisService,
    private readonly leadAccessService: LeadAccessService,
  ) {}

  /**
   * Downloads the sound and stores it encrypted, then has it transcribed. WhatsApp deletes its copy after
   * a while, so this happens as soon as the note arrives. `onChange` is called after each step, with true
   * once there is text for the AI to read. Never throws.
   */
  async store(
    note: SavedVoiceNote,
    download: () => Promise<Buffer>,
    onChange: (hasNewText: boolean) => Promise<void>,
  ): Promise<void> {
    try {
      const audio = await this.saveAudio(note, download);
      await onChange(false);
      if (audio && this.transcriber.isConnected()) {
        await onChange(await this.transcribe(note, audio));
      }
    } catch (error: unknown) {
      this.logFailure('store', note, error);
    }
  }

  /** GET /leads/:id/voice-notes/:activityId (assignee or team leader) */
  async getAudio(
    leadId: string,
    activityId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<{ audio: Buffer; mimeType: string }> {
    const lead = await this.leadAccessService.findReadable(leadId, user);
    const note = await this.prisma.tenant.voiceNote.findFirst({
      where: { activityId, activity: { leadId: lead.id } },
      select: { audioEncrypted: true, mimeType: true },
    });
    if (!note?.audioEncrypted) {
      throw new NotFoundException('Voice note not found');
    }
    return {
      audio: this.crypto.decryptBytes(note.audioEncrypted),
      mimeType: note.mimeType,
    };
  }

  private async saveAudio(
    note: SavedVoiceNote,
    download: () => Promise<Buffer>,
  ): Promise<Buffer | null> {
    let audio: Buffer | null = null;
    try {
      audio = await download();
      if (audio.length === 0 || audio.length > MAX_BYTES) {
        this.logger.warn(
          `Voice note not stored activityId=${note.activityId} bytes=${audio.length}`,
        );
        audio = null;
      }
    } catch (error: unknown) {
      this.logFailure('download', note, error);
    }
    await this.prisma.tenantTransactionFor(note.brokerageId, (tx) =>
      tx.voiceNote.update({
        where: { activityId: note.activityId },
        data: audio
          ? {
              audioStatus: VoiceAudioStatus.SAVED,
              audioEncrypted: this.crypto.encryptBytes(audio),
            }
          : { audioStatus: VoiceAudioStatus.FAILED },
      }),
    );
    return audio;
  }

  /** From here on, the transcript is the text of the message, like one that was typed. */
  private async transcribe(
    note: SavedVoiceNote,
    audio: Buffer,
  ): Promise<boolean> {
    const { activityId, brokerageId, leadId } = note;
    const transcript = await this.transcriber
      .transcribe(audio, note.mimeType)
      .catch((error: unknown) => {
        this.logFailure('transcribe', note, error);
        return null;
      });
    const text = transcript?.text.trim();
    return this.prisma.tenantTransactionFor(brokerageId, async (tx) => {
      await tx.voiceNote.update({
        where: { activityId },
        data: text
          ? {
              transcriptStatus: TranscriptStatus.DONE,
              confidence: transcript?.confidence,
              transcriberVersion: transcript?.version,
            }
          : { transcriptStatus: TranscriptStatus.FAILED },
      });
      if (!text) {
        return false;
      }
      const { direction } = await tx.activity.update({
        where: { id: activityId },
        data: { content: text },
        select: { direction: true },
      });
      if (direction === ActivityDirection.OUTBOUND) {
        return false;
      }
      await this.messageAnalysisService.createPending(tx, {
        brokerageId,
        leadId,
        activityId,
      });
      return true;
    });
  }

  /** Names only: an error can repeat what was said. */
  private logFailure(
    what: string,
    { activityId }: SavedVoiceNote,
    error: unknown,
  ): void {
    this.logger.error(
      `Voice note could not ${what} activityId=${activityId}: ${error instanceof Error ? error.name : 'unknown'}`,
    );
  }
}
