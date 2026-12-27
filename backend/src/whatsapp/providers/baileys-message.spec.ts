import * as baileys from 'baileys';
import type { WAMessage } from 'baileys';
import { BaileysMessageSource, toIncomingMessage } from './baileys-message';
import { offReason } from './baileys.provider';

const CLIENT_PHONE = '201001234567@s.whatsapp.net';
const CLIENT_HIDDEN = '123456789012345@lid';
const MY_PHONE = '201119999999@s.whatsapp.net';

const source: BaileysMessageSource = {
  isMe: (id) => baileys.areJidsSameUser(id, MY_PHONE),
  findPhoneId: () => Promise.resolve(null),
  download: () => Promise.resolve(Buffer.from('sound')),
};

const read = (
  key: Partial<WAMessage['key']>,
  message: WAMessage['message'] = { conversation: ' عايز شقة ' },
  from: Partial<BaileysMessageSource> = {},
) =>
  toIncomingMessage(baileys, { ...source, ...from }, {
    key: { id: 'A1', remoteJid: CLIENT_PHONE, fromMe: false, ...key },
    message,
    messageTimestamp: 1_800_000_000,
    pushName: 'Mona',
  } as WAMessage);

describe('toIncomingMessage', () => {
  it('reads a text from a phone number', async () => {
    expect(await read({})).toEqual({
      id: 'A1',
      fromMe: false,
      client: { phone: '+201001234567', hiddenId: null, name: 'Mona' },
      sentAt: new Date(1_800_000_000_000),
      content: { kind: 'text', text: 'عايز شقة' },
    });
  });

  it('finds the number of a hidden ID in the message, or else in what Baileys knows', async () => {
    const inMessage = await read({
      remoteJid: CLIENT_HIDDEN,
      remoteJidAlt: CLIENT_PHONE,
    });
    const known = await read({ remoteJid: CLIENT_HIDDEN }, undefined, {
      findPhoneId: () => Promise.resolve(CLIENT_PHONE),
    });
    for (const message of [inMessage, known]) {
      expect(message?.client).toMatchObject({
        phone: '+201001234567',
        hiddenId: '123456789012345',
      });
    }
  });

  it('gives no number when WhatsApp hides it', async () => {
    expect((await read({ remoteJid: CLIENT_HIDDEN }))?.client.phone).toBeNull();
  });

  it("never takes the broker's own number for the client's", async () => {
    const message = await read({
      remoteJid: CLIENT_HIDDEN,
      remoteJidAlt: MY_PHONE,
      fromMe: true,
    });
    expect(message).toMatchObject({
      fromMe: true,
      client: { phone: null, hiddenId: '123456789012345', name: null },
    });
  });

  it('skips groups, reactions, photos with no words, and notes to self', async () => {
    expect(await read({ remoteJid: '12345-678@g.us' })).toBeNull();
    expect(await read({ remoteJid: MY_PHONE, fromMe: true })).toBeNull();
    expect(await read({}, { reactionMessage: { text: '👍' } })).toBeNull();
    expect(await read({}, { imageMessage: {} })).toBeNull();
  });

  it('reads the words under a photo, and a text in a disappearing chat', async () => {
    expect(
      (await read({}, { imageMessage: { caption: 'دي الشقة' } }))?.content,
    ).toEqual({ kind: 'text', text: 'دي الشقة' });
    expect(
      (
        await read(
          {},
          {
            ephemeralMessage: {
              message: { extendedTextMessage: { text: 'تمام' } },
            },
          },
        )
      )?.content,
    ).toEqual({ kind: 'text', text: 'تمام' });
  });

  it('reads a voice note, and downloads it only when asked', async () => {
    const message = await read(
      {},
      { audioMessage: { seconds: 7, mimetype: 'audio/ogg; codecs=opus' } },
    );
    expect(message?.content).toMatchObject({
      kind: 'voice',
      seconds: 7,
      mimeType: 'audio/ogg; codecs=opus',
    });
    if (message?.content.kind === 'voice') {
      expect((await message.content.download()).toString()).toBe('sound');
    }
  });
});

describe('offReason', () => {
  it('stops on a ban or a refused login, so that WhatsApp is not asked again and again', () => {
    for (const code of [402, 403, 406]) {
      expect(offReason(code, true)).toBe('REFUSED_BY_WHATSAPP');
    }
    expect(offReason(405, true)).toBe('OUTDATED');
    expect(offReason(401, true)).toBe('LOGGED_OUT');
    expect(offReason(440, true)).toBe('USED_ELSEWHERE');
  });

  it('connects again after a lost connection, and after the restart that follows a scan', () => {
    for (const code of [408, 428, 503, 515, undefined]) {
      expect(offReason(code, true)).toBeNull();
    }
    expect(offReason(515, false)).toBeNull();
  });

  it('gives up when nobody scanned the QR code', () => {
    expect(offReason(408, false)).toBe('QR_EXPIRED');
  });
});
