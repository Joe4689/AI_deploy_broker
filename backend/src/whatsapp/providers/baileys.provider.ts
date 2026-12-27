import { chmod, mkdir, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import type { ConnectionState, WAMessage } from 'baileys';
import { toIncomingMessage } from './baileys-message';
import {
  WhatsappHandlers,
  WhatsappLink,
  WhatsappOffReason,
  WhatsappOwner,
  WhatsappProvider,
} from './whatsapp-provider';

const SESSION_FILE = /^([\w-]+)\.db$/;
const FOLDER = /^[\w-]+$/;

// Another server uses the login, or it works again after an update of Baileys
const KEEPS_LOGIN = new Set<WhatsappOffReason>(['USED_ELSEWHERE', 'OUTDATED']);

// Baileys logs message contents at some levels, so its log goes nowhere. Failures are logged here
const SILENT_LOGGER = {
  level: 'silent',
  child: () => SILENT_LOGGER,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Connects as a linked device, like WhatsApp Web. This is not an official way to use WhatsApp, and
 * WhatsApp can ban the number: see docs/adr/0013. It only receives. It never sends a message, marks
 * one as read or shows the broker as online.
 *
 * Each login is one SQLite file that only this user account can open. Whoever has the file can read
 * and send WhatsApp messages as the broker.
 */
export class BaileysProvider extends WhatsappProvider {
  private readonly logger = new Logger(BaileysProvider.name);
  private readonly dir: string;

  constructor(sessionDir: string) {
    super();
    this.dir = resolve(sessionDir);
  }

  async listSaved(): Promise<WhatsappOwner[]> {
    const owners: WhatsappOwner[] = [];
    for (const brokerageId of await list(this.dir)) {
      if (!FOLDER.test(brokerageId)) {
        continue;
      }
      for (const file of await list(join(this.dir, brokerageId))) {
        const userId = SESSION_FILE.exec(file)?.[1];
        if (userId) {
          owners.push({ brokerageId, userId });
        }
      }
    }
    return owners;
  }

  async open(
    owner: WhatsappOwner,
    { onState, onMessage }: WhatsappHandlers,
  ): Promise<WhatsappLink> {
    // Loaded on first use: most servers and tests never need it
    const baileys = await import('baileys');
    const file = await this.prepareFile(owner);
    const { state, saveCreds, close } = await baileys.useSqliteAuthState({
      dbPath: file,
      driver: 'node:sqlite',
    });
    await chmod(file, 0o600);

    const { RECENT, FULL } = baileys.proto.HistorySync.HistorySyncType;
    const sock = baileys.makeWASocket({
      auth: {
        creds: state.creds,
        keys: baileys.makeCacheableSignalKeyStore(state.keys, SILENT_LOGGER),
      },
      logger: SILENT_LOGGER,
      // Baileys then reconnects by itself, following this
      autoConnect: false,
      reconnect: (context) =>
        offReason(context.statusCode, context.isLoggedIn)
          ? false
          : baileys.defaultReconnectPolicy(context),
      // Else the broker's phone stops showing notifications
      markOnlineOnConnect: false,
      // Old chats are not imported. The small first chunks stay: they map hidden IDs to phone numbers
      syncFullHistory: false,
      shouldSyncHistoryMessage: ({ syncType }) =>
        syncType !== RECENT && syncType !== FULL,
      // Never decrypted, so never seen by BrokerIQ
      shouldIgnoreJid: (id) =>
        Boolean(
          baileys.isJidGroup(id) ||
          baileys.isJidBroadcast(id) ||
          baileys.isJidNewsletter(id),
        ),
    });

    const stop = async () => {
      await sock.destroy();
      close();
    };
    const forget = async () => {
      await stop();
      await this.deleteFiles(file);
    };

    let hadQr = false;
    sock.ev.on('creds.update', () => {
      void saveCreds();
    });
    sock.ev.on('connection.update', (update) => {
      if (update.qr) {
        hadQr = true;
        onState({ status: 'SCAN_QR', qr: update.qr });
      } else if (update.connection === 'open') {
        const phone = baileys.jidDecode(state.creds.me?.id)?.user;
        onState({ status: 'CONNECTED', phone: phone ? `+${phone}` : null });
      } else if (update.connection === 'close') {
        const code = statusCodeOf(update.lastDisconnect);
        const reason = offReason(code, Boolean(state.creds.me));
        this.logger.warn(
          `WhatsApp closed userId=${owner.userId} code=${code ?? 'none'} ${reason ?? 'reconnecting'}`,
        );
        if (!reason) {
          onState({ status: 'RECONNECTING' });
          return;
        }
        const end = KEEPS_LOGIN.has(reason) ? stop : forget;
        void end()
          .catch((error: unknown) => this.logFailure('clean up', error))
          .finally(() =>
            onState({
              status: 'OFF',
              // Without a QR code, it never reached WhatsApp
              reason: reason === 'QR_EXPIRED' && !hadQr ? 'FAILED' : reason,
            }),
          );
      }
    });

    const source = {
      isMe: (id: string) =>
        [state.creds.me?.id, state.creds.me?.lid].some((me) =>
          baileys.areJidsSameUser(me, id),
        ),
      findPhoneId: (hiddenId: string) =>
        sock.signalRepository.lidMapping.getPNForLID(hiddenId),
      download: (message: WAMessage) =>
        sock.downloadMediaMessage(message, 'buffer', {}),
    };
    // One after the other, so that they arrive in the order of the chat
    let queue = Promise.resolve();
    sock.ev.on('messages.upsert', ({ messages }) => {
      for (const message of messages) {
        queue = queue
          .then(async () => {
            const incoming = await toIncomingMessage(baileys, source, message);
            if (incoming) {
              onMessage(incoming);
            }
          })
          .catch((error: unknown) => this.logFailure('read a message', error));
      }
    });

    onState({ status: 'CONNECTING' });
    // The state tells how it went. Without a catch, a QR code that nobody scans would be an unhandled error
    void sock.connect().catch(() => undefined);

    return {
      close: stop,
      unlink: async () => {
        await sock
          .logout()
          .catch((error: unknown) => this.logFailure('log out', error));
        await forget();
      },
    };
  }

  private async prepareFile({
    brokerageId,
    userId,
  }: WhatsappOwner): Promise<string> {
    if (!FOLDER.test(brokerageId) || !FOLDER.test(userId)) {
      throw new Error('An ID cannot be used as a file name');
    }
    const folder = join(this.dir, brokerageId);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    return join(folder, `${userId}.db`);
  }

  private async deleteFiles(file: string): Promise<void> {
    await Promise.all(
      ['', '-wal', '-shm', '-journal'].map((end) =>
        rm(file + end, { force: true }),
      ),
    );
  }

  /** Names only: an error can repeat a phone number or a message. */
  private logFailure(what: string, error: unknown): void {
    this.logger.error(
      `WhatsApp could not ${what}: ${error instanceof Error ? error.name : 'unknown'}`,
    );
  }
}

async function list(dir: string): Promise<string[]> {
  return readdir(dir).catch(() => []);
}

function statusCodeOf(
  last: ConnectionState['lastDisconnect'],
): number | undefined {
  const error = last?.error as { output?: { statusCode?: number } } | undefined;
  return error?.output?.statusCode;
}

/**
 * Null when connecting again can help. Unlike the default of Baileys, a ban or a refused login is not
 * tried again: https://baileys.wiki/concepts/connection#login-failures
 */
export function offReason(
  code: number | undefined,
  wasPaired: boolean,
): WhatsappOffReason | null {
  switch (code) {
    // Normal right after a scan
    case 515:
      return null;
    case 401:
      return 'LOGGED_OUT';
    case 402:
    case 403:
    case 406:
    case 411:
      return 'REFUSED_BY_WHATSAPP';
    case 405:
    case 409:
      return 'OUTDATED';
    case 440:
      return 'USED_ELSEWHERE';
    default:
      return wasPaired ? null : 'QR_EXPIRED';
  }
}
