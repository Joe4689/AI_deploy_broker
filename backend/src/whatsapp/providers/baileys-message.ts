import type { WAMessage } from 'baileys';
import type { IncomingWhatsappMessage } from './whatsapp-provider';

type Baileys = typeof import('baileys');

/** What this needs from a connected socket. */
export interface BaileysMessageSource {
  isMe: (id: string) => boolean;
  findPhoneId: (hiddenId: string) => Promise<string | null>;
  download: (message: WAMessage) => Promise<Buffer>;
}

/** Null for what BrokerIQ does not save: groups, channels, reactions, and files with no text. */
export async function toIncomingMessage(
  baileys: Baileys,
  source: BaileysMessageSource,
  message: WAMessage,
): Promise<IncomingWhatsappMessage | null> {
  const { key } = message;
  // On the broker's own messages, remoteJidAlt can be the broker's number and not the client's
  const chatIds = [key.remoteJid, key.remoteJidAlt].filter(
    (id): id is string => Boolean(id) && !source.isMe(id!),
  );
  const hiddenId = chatIds.find((id) => baileys.isLidUser(id));
  let phoneId = chatIds.find((id) => baileys.isPnUser(id));
  if (!key.id || (!hiddenId && !phoneId) || !baileys.isRealMessage(message)) {
    return null;
  }
  const content = readContent(baileys, source, message);
  if (!content) {
    return null;
  }
  if (!phoneId && hiddenId) {
    phoneId = (await source.findPhoneId(hiddenId)) ?? undefined;
  }
  const phone = baileys.jidDecode(phoneId)?.user;
  return {
    id: key.id,
    fromMe: Boolean(key.fromMe),
    client: {
      phone: phone ? `+${phone}` : null,
      hiddenId: baileys.jidDecode(hiddenId)?.user ?? null,
      // On the broker's own messages this is the broker's name
      name: key.fromMe ? null : (message.pushName ?? null),
    },
    sentAt: new Date(baileys.toNumber(message.messageTimestamp) * 1000),
    content,
  };
}

function readContent(
  baileys: Baileys,
  source: BaileysMessageSource,
  message: WAMessage,
): IncomingWhatsappMessage['content'] | null {
  // Takes the message out of wrappers, such as the one of a chat with disappearing messages
  const content = baileys.normalizeMessageContent(message.message);
  const audio = content?.audioMessage;
  if (audio) {
    return {
      kind: 'voice',
      seconds: audio.seconds ?? 0,
      mimeType: audio.mimetype ?? 'audio/ogg; codecs=opus',
      download: () => source.download(message),
    };
  }
  const text = (
    content?.conversation ??
    content?.extendedTextMessage?.text ??
    // The words under a photo, a video or a file
    content?.imageMessage?.caption ??
    content?.videoMessage?.caption ??
    content?.documentMessage?.caption
  )?.trim();
  return text ? { kind: 'text', text } : null;
}
