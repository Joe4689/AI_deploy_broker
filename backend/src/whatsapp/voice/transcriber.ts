import { Injectable } from '@nestjs/common';

export interface Transcript {
  text: string;
  /** 0 to 1, or null when the model gives none. */
  confidence: number | null;
  /** Saved with the transcript, such as "whisper-large-v3". */
  version: string;
}

/**
 * The place of the transcription module (M3). To connect it, write a class that extends this one and
 * use it for `Transcriber` in whatsapp.module.ts. Nothing else changes: the text of a voice note is
 * then shown in the chat, and read and scored like a typed message.
 *
 * Under rule C2, sound stays on our own machines, so the model has to run there.
 */
export abstract class Transcriber {
  abstract isConnected(): boolean;
  /** Throws when the sound cannot be read. The voice note is then marked as failed. */
  abstract transcribe(audio: Buffer, mimeType: string): Promise<Transcript>;
}

/** Until the module exists: voice notes stay "not transcribed yet". */
@Injectable()
export class NoTranscriber extends Transcriber {
  isConnected(): boolean {
    return false;
  }

  transcribe(): Promise<Transcript> {
    return Promise.reject(new Error('No transcription module is connected'));
  }
}
