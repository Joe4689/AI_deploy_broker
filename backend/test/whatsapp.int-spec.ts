import * as http from 'node:http';
import * as net from 'node:net';
import request from 'supertest';
import { FieldCryptoService } from '../src/crypto/field-crypto.service';
import { Transcriber } from '../src/whatsapp/voice/transcriber';
import { FakeM1 } from './fakes/fake-m1';
import { startBackend, TestBackend } from './start-backend';

const CAIRO = 'brk-cairo-prime-1';
const BROKER_1 = 'usr-cairo-broker-1';
const LEAD = 'clh1whatsapp000000000001';
const LEAD_OF_BROKER_2 = 'clh1whatsapp000000000002';
const HIDDEN_LEAD = 'clh1whatsapp000000000003';
const PHONE = '+201055550001';
const PHONE_OF_BROKER_2 = '+201055550002';

interface LiveEvent {
  type: string;
  leadId?: string;
  activity?: {
    id: string;
    content: string | null;
    direction: string;
    voiceNote?: { audio: string; transcript: string; seconds: number };
  };
  connection?: { status: string; qr?: string };
}

/** An open page of the web app. */
class OpenPage {
  readonly events: LiveEvent[] = [];
  private request?: http.ClientRequest;

  async open(port: number, token: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.request = http.get(
        {
          port,
          path: '/api/v1/live-events',
          headers: { Authorization: `Bearer ${token}` },
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          let rest = '';
          res.on('data', (chunk) => {
            const parts = (rest + String(chunk)).split('\n\n');
            rest = parts.pop()!;
            for (const part of parts) {
              const data = /^data: (.*)$/m.exec(part)?.[1];
              if (data) {
                this.events.push(JSON.parse(data) as LiveEvent);
              }
            }
          });
          res.on('error', () => undefined);
          resolve();
        },
      );
      this.request.on('error', reject);
    });
  }

  close(): void {
    this.request?.destroy();
  }

  find(test: (event: LiveEvent) => boolean): Promise<LiveEvent> {
    return waitFor(() => this.events.find(test));
  }
}

async function waitFor<T>(
  get: () => T | undefined | false | Promise<T | undefined | false>,
): Promise<T> {
  const end = Date.now() + 5000;
  for (;;) {
    const value = await get();
    if (value) {
      return value;
    }
    if (Date.now() > end) {
      throw new Error('Waited 5 seconds for nothing');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('WhatsApp (Integration)', () => {
  const m1 = new FakeM1();
  let backend: TestBackend;
  let broker1: string;
  let broker2: string;
  let leader: string;
  let page: OpenPage;

  const api = (
    token: string,
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: object,
  ) =>
    request(backend.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const query = async (sql: string, values: unknown[] = []) =>
    (await backend.ownerPool.query(sql, values)).rows;

  const addLead = async (id: string, phone: string, assignee = BROKER_1) => {
    const crypto = backend.app.get(FieldCryptoService, { strict: false });
    await query(
      `INSERT INTO leads (id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "brokerageId", "assignedToId", "assignedAt", "assignedManually", "createdAt", "updatedAt")
       VALUES ($1, 'WhatsApp Test Lead', $2, $3, 'NEW', 'MEDIUM', $4, $5, NOW(), true, NOW(), NOW())`,
      [
        id,
        crypto.encrypt(phone),
        crypto.blindIndex(crypto.normalizePhone(phone)),
        CAIRO,
        assignee,
      ],
    );
  };

  const arrive = async (body: object, token = broker1) => {
    const answer = await api(
      token,
      'post',
      '/whatsapp/simulated/messages',
      body,
    ).expect(202);
    return answer.body.id as string;
  };

  const connect = async (token: string) => {
    await api(token, 'post', '/whatsapp/connection').expect(202);
    await api(token, 'post', '/whatsapp/simulated/scan').expect(204);
  };

  const saved = (whatsappId: string) =>
    query(`SELECT * FROM activities WHERE "whatsappMessageId" = $1`, [
      whatsappId,
    ]);

  const countRows = async () => {
    const [row] = await query(
      `SELECT (SELECT count(*) FROM activities)::int AS activities, (SELECT count(*) FROM whatsapp_senders)::int AS senders`,
    );
    return row as { activities: number; senders: number };
  };

  beforeAll(async () => {
    backend = await startBackend({
      M1_URL: await m1.start(),
      M1_API_TOKEN: 'whatsapp-test-token-12345',
      M1_TIMEOUT_MS: 2000,
      WHATSAPP_PROVIDER: 'simulated',
    });
    broker1 = await backend.login('broker1.cairo@brokeriq.com');
    broker2 = await backend.login('broker2.cairo@brokeriq.com');
    leader = await backend.login('leader.cairo@brokeriq.com');
    await addLead(LEAD, PHONE);
    await addLead(LEAD_OF_BROKER_2, PHONE_OF_BROKER_2, 'usr-cairo-broker-2');
    await addLead(HIDDEN_LEAD, '+201055550003');
    page = new OpenPage();
    const { port } = backend.app.getHttpServer().address() as net.AddressInfo;
    await page.open(port, broker1);
  });

  afterAll(async () => {
    page?.close();
    await backend?.stop();
    await m1.stop();
  });

  it('shows the QR code, then the connected number, on the open page', async () => {
    expect(
      (await api(broker1, 'get', '/whatsapp/connection').expect(200)).body,
    ).toEqual({ status: 'OFF' });
    await arriveIsRefused();
    const { body } = await api(broker1, 'post', '/whatsapp/connection').expect(
      202,
    );
    expect(body).toEqual({ status: 'SCAN_QR', qr: 'simulated-whatsapp' });
    await api(broker1, 'post', '/whatsapp/simulated/scan').expect(204);
    await page.find(
      ({ type, connection }) =>
        type === 'whatsapp' && connection?.status === 'CONNECTED',
    );
    // Each broker has their own
    expect((await api(broker2, 'get', '/whatsapp/connection')).body).toEqual({
      status: 'OFF',
    });
  });

  const arriveIsRefused = () =>
    api(broker1, 'post', '/whatsapp/simulated/messages', {
      phone: PHONE,
      text: 'too early',
    }).expect(409);

  it('saves a client message on the lead, shows it, reads it and scores the lead', async () => {
    const id = await arrive({ phone: PHONE, text: 'viewing_request budget' });
    const shown = await page.find(
      ({ activity }) => activity?.content === 'viewing_request budget',
    );
    expect(shown).toMatchObject({
      type: 'message',
      leadId: LEAD,
      activity: { direction: 'INBOUND' },
    });
    await page.find(({ type, leadId }) => type === 'lead' && leadId === LEAD);

    expect(await saved(id)).toHaveLength(1);
    const { body: lead } = await api(broker1, 'get', `/leads/${LEAD}`).expect(
      200,
    );
    // An unanswered client message is no contact by the broker yet
    expect(lead.status).toBe('NEW');
    const [score] = await query(
      `SELECT s."leadId", r.trigger FROM lead_scores s JOIN scoring_runs r ON r.id = s."runId" WHERE s."leadId" = $1`,
      [LEAD],
    );
    expect(score).toEqual({ leadId: LEAD, trigger: 'MESSAGE' });
  });

  it('is quick: from arrival to the page and to the score', async () => {
    const toPage: number[] = [];
    const toScore: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const text = `viewing_request ${i}`;
      const from = page.events.length;
      const start = performance.now();
      await arrive({ phone: PHONE, text });
      await page.find(({ activity }) => activity?.content === text);
      toPage.push(performance.now() - start);
      await waitFor(() =>
        page.events.slice(from).some(({ type }) => type === 'lead'),
      );
      toScore.push(performance.now() - start);
    }
    const middle = (all: number[]) => all.sort((a, b) => a - b)[10];
    process.stdout.write(
      `WhatsApp latency, middle of 20: page ${middle(toPage).toFixed()} ms, score ${middle(toScore).toFixed()} ms (M1 answers at once); slowest ${toPage.at(-1)!.toFixed()} and ${toScore.at(-1)!.toFixed()} ms\n`,
    );
    expect(middle(toPage)).toBeLessThan(1000);
  });

  it('saves a message once, also when it comes again at the same moment', async () => {
    const id = 'REPEATED-1';
    await Promise.all(
      [1, 2, 3].map(() => arrive({ phone: PHONE, id, text: 'again' })),
    );
    await arrive({ phone: PHONE, text: 'after the repeats' });
    await page.find(
      ({ activity }) => activity?.content === 'after the repeats',
    );
    expect(await saved(id)).toHaveLength(1);
  });

  it('saves nothing about a number that is not a lead of this broker', async () => {
    const before = await countRows();
    await arrive({ phone: '+201099999999', name: 'My cousin', text: 'hi' });
    await arrive({ phone: PHONE_OF_BROKER_2, text: 'wrong broker' });
    await arrive({ phone: PHONE, text: 'the last one' });
    await page.find(({ activity }) => activity?.content === 'the last one');
    expect(await countRows()).toEqual({
      ...before,
      activities: before.activities + 1,
    });
  });

  it('counts a reply from the phone as contact, and does not send it to the AI', async () => {
    const id = await arrive({ phone: PHONE, fromMe: true, text: 'my reply' });
    await page.find(({ activity }) => activity?.content === 'my reply');
    const [row] = await saved(id);
    expect(row.direction).toBe('OUTBOUND');
    const [lead] = await query(
      `SELECT status, "lastContactedAt" FROM leads WHERE id = $1`,
      [LEAD],
    );
    expect(lead.status).toBe('CONTACTED');
    expect(lead.lastContactedAt).toEqual(row.occurredAt);
    expect(m1.texts).not.toContain('my reply');
  });

  it('asks who a hidden number is, then saves what waited and what follows', async () => {
    const hiddenId = '123456789012345';
    await arrive({ hiddenId, name: 'Mona', text: 'hidden one' });
    await arrive({ hiddenId, name: 'Mona', text: 'hidden two' });
    await page.find(({ type }) => type === 'whatsapp-senders');
    const { body: senders } = await api(broker1, 'get', '/whatsapp/senders');
    expect(senders).toEqual([expect.objectContaining({ name: 'Mona' })]);
    expect(page.events.some((e) => e.activity?.content === 'hidden one')).toBe(
      false,
    );

    const path = `/whatsapp/senders/${senders[0].id}/link`;
    await api(broker2, 'post', path, { leadId: LEAD_OF_BROKER_2 }).expect(404);
    await api(broker1, 'post', path, { leadId: LEAD_OF_BROKER_2 }).expect(404);
    await api(broker1, 'post', path, { leadId: HIDDEN_LEAD }).expect(204);
    await arrive({ hiddenId, text: 'hidden three' });
    await page.find(({ activity }) => activity?.content === 'hidden three');
    const rows = await query(
      `SELECT content FROM activities WHERE "leadId" = $1 ORDER BY "occurredAt", "createdAt"`,
      [HIDDEN_LEAD],
    );
    expect(rows.map(({ content }) => content)).toEqual([
      'hidden one',
      'hidden two',
      'hidden three',
    ]);
    expect((await api(broker1, 'get', '/whatsapp/senders')).body).toEqual([]);

    // The number shows up later, and is not the one on the lead
    await arrive({ hiddenId, phone: '+201099999998', text: 'hidden four' });
    const { leadId } = await page.find(
      ({ activity }) => activity?.content === 'hidden four',
    );
    expect(leadId).toBe(HIDDEN_LEAD);
  });

  it('never shows an ignored person again', async () => {
    const hiddenId = '999999999999999';
    await arrive({ hiddenId, name: 'My cousin', text: 'family matter' });
    const [sender] = await waitFor(async () => {
      const { body } = await api(broker1, 'get', '/whatsapp/senders');
      return body.length > 0 && body;
    });
    await api(broker1, 'post', `/whatsapp/senders/${sender.id}/ignore`).expect(
      204,
    );
    await arrive({ hiddenId, name: 'My cousin', text: 'family matter 2' });
    await arrive({ phone: PHONE, text: 'after the cousin' });
    await page.find(({ activity }) => activity?.content === 'after the cousin');
    expect((await api(broker1, 'get', '/whatsapp/senders')).body).toEqual([]);
    expect(
      await query(`SELECT name FROM whatsapp_senders WHERE id = $1`, [
        sender.id,
      ]),
    ).toEqual([{ name: null }]);
    expect(
      await query(`SELECT 1 FROM activities WHERE content LIKE 'family%'`),
    ).toEqual([]);
  });

  describe('voice notes', () => {
    const arriveVoice = async () => {
      const id = await arrive({ phone: PHONE, voiceSeconds: 2 });
      const { activity } = await page.find(
        (event) =>
          event.activity?.voiceNote?.audio === 'SAVED' &&
          !seen.has(event.activity.id),
      );
      seen.add(activity!.id);
      return { id, activity: activity! };
    };
    const seen = new Set<string>();

    it('stores the sound encrypted, plays it, and waits for the transcription module', async () => {
      const { activity } = await arriveVoice();
      expect(activity).toMatchObject({
        content: null,
        voiceNote: { seconds: 2, transcript: 'WAITING' },
      });
      const path = `/leads/${LEAD}/voice-notes/${activity.id}`;
      for (const token of [broker1, leader]) {
        const { body, headers } = await api(token, 'get', path).expect(200);
        expect(headers['content-type']).toBe('audio/wav');
        expect((body as Buffer).subarray(0, 4).toString()).toBe('RIFF');
      }
      await api(broker2, 'get', path).expect(404);

      const [row] = await query(
        `SELECT "audioEncrypted" FROM voice_notes WHERE "activityId" = $1`,
        [activity.id],
      );
      expect((row.audioEncrypted as Buffer).includes('RIFF')).toBe(false);
      // Nothing to read yet, and it does not hold back the score
      expect(
        await query(`SELECT 1 FROM message_analyses WHERE "activityId" = $1`, [
          activity.id,
        ]),
      ).toEqual([]);
    });

    it('with a transcription module, reads and scores the text like a typed message', async () => {
      const transcriber = backend.app.get(Transcriber, { strict: false });
      transcriber.isConnected = () => true;
      transcriber.transcribe = () =>
        Promise.resolve({
          text: ' viewing_request spoken ',
          confidence: 0.8,
          version: 'test-asr',
        });
      const from = page.events.length;
      const { activity } = await arriveVoice();
      const shown = await page.find(
        (event) =>
          event.activity?.id === activity.id && event.activity.content !== null,
      );
      expect(shown.activity).toMatchObject({
        content: 'viewing_request spoken',
        voiceNote: {
          transcript: 'DONE',
          confidence: 0.8,
          transcriber: 'test-asr',
        },
      });
      await waitFor(() =>
        page.events.slice(from).some(({ type }) => type === 'lead'),
      );
      expect(m1.texts).toContain('viewing_request spoken');
    });

    it('marks a voice note that cannot be transcribed', async () => {
      const transcriber = backend.app.get(Transcriber, { strict: false });
      transcriber.transcribe = () => Promise.reject(new Error('no'));
      const { activity } = await arriveVoice();
      await page.find(
        (event) =>
          event.activity?.id === activity.id &&
          event.activity.voiceNote?.transcript === 'FAILED',
      );
    });
  });

  it('leaves a message unread while M1 is down, and the button reads it', async () => {
    m1.respond = (_, res) => FakeM1.send(res, 503, {});
    const id = await arrive({ phone: PHONE, text: 'viewing_request later' });
    const [{ id: activityId }] = await waitFor(async () => {
      const rows = await saved(id);
      return rows.length > 0 && rows;
    });
    const status = async () => {
      const [row] = await query(
        `SELECT status FROM message_analyses WHERE "activityId" = $1`,
        [activityId],
      );
      return row.status as string;
    };
    // It is tried twice
    await waitFor(
      () => m1.texts.filter((t) => t === 'viewing_request later').length === 2,
    );
    expect(await status()).toBe('PENDING');
    m1.respond = null;
    const { body: run } = await api(broker1, 'post', '/scoring-runs').expect(
      202,
    );
    await waitFor(async () => {
      const { body } = await api(broker1, 'get', `/scoring-runs/${run.id}`);
      return body.status === 'COMPLETED';
    });
    expect(await status()).toBe('DONE');
  });

  it('lists the chats of all leads in one request', async () => {
    const { body } = await api(broker1, 'get', '/conversations').expect(200);
    const ids = body.map(({ leadId }: { leadId: string }) => leadId);
    expect(ids.slice(0, 2)).toEqual([LEAD, HIDDEN_LEAD]);
    expect(ids).not.toContain(LEAD_OF_BROKER_2);
    expect(body[0].last.content).toBe('viewing_request later');
    const { body: found } = await api(
      broker1,
      'get',
      '/conversations?search=hidden%20three',
    ).expect(200);
    expect(found).toHaveLength(1);
    expect(found[0].leadId).toBe(HIDDEN_LEAD);
  });

  it('shows the message to the team leader too, and to nobody else', async () => {
    const { port } = backend.app.getHttpServer().address() as net.AddressInfo;
    const pages = [new OpenPage(), new OpenPage()];
    await pages[0].open(port, leader);
    await pages[1].open(port, broker2);
    await arrive({ phone: PHONE, text: 'who sees this' });
    await pages[0].find(
      ({ activity }) => activity?.content === 'who sees this',
    );
    expect(pages[1].events.filter(({ type }) => type !== 'ping')).toEqual([]);
    // These two stay open: a server that stops must close them itself
  });

  it('turns off', async () => {
    const { body } = await api(
      broker1,
      'delete',
      '/whatsapp/connection',
    ).expect(200);
    expect(body).toEqual({ status: 'OFF' });
    await arriveIsRefused();
    await connect(broker1);
    await arrive({ phone: PHONE, text: 'back again' });
    await page.find(({ activity }) => activity?.content === 'back again');
  });

  it('answers 503, and has no simulated routes, when no provider is set', async () => {
    const app = await backend.startApp({ WHATSAPP_PROVIDER: '' });
    const call = (method: 'get' | 'post', path: string) =>
      request(app.getHttpServer())
        [method](`/api/v1/whatsapp/${path}`)
        .set('Authorization', `Bearer ${broker1}`);
    expect((await call('get', 'connection').expect(200)).body).toEqual({
      status: 'NOT_SET_UP',
    });
    const { body } = await call('post', 'connection').expect(503);
    expect(body.code).toBe('WHATSAPP_NOT_CONFIGURED');
    await call('post', 'simulated/scan').expect(404);
  });
});
