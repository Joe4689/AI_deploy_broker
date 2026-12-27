import * as http from 'node:http';
import * as net from 'node:net';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGES_PER_RUN } from '../src/scoring/scoring-runs.service';
import { THESIS_POINTS } from '../src/scoring/scoring-points';
import { startBackend, TestBackend } from './start-backend';

const CAIRO = 'brk-cairo-prime-1';
const ALEX = 'brk-alex-estates-1';
const LEAD_1 = 'clh1score000000000000001';
const LEAD_2 = 'clh1score000000000000002';
const LEAD_3 = 'clh1score000000000000003';
const HOUR_MS = 3_600_000;

/**
 * Stands in for M1: a message that says "viewing_request budget" has the intent viewing_request
 * and a total price. A test can put another answer in `respond`.
 */
class FakeM1 {
  readonly texts: string[] = [];
  respond: ((text: string, res: http.ServerResponse) => boolean) | null = null;
  private readonly server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (req.url === '/v1/match-tag') {
        const { description } = JSON.parse(raw) as { description: string };
        const sure = description in THESIS_POINTS.intents;
        FakeM1.send(res, 200, { intent: sure ? description : null, sure });
        return;
      }
      const { text } = JSON.parse(raw) as { text: string };
      this.texts.push(text);
      if (!this.respond?.(text, res)) {
        FakeM1.send(res, 200, FakeM1.read(text));
      }
    });
  });

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, resolve));
    return `http://127.0.0.1:${(this.server.address() as net.AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  static send(res: http.ServerResponse, status: number, body: unknown): true {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
    return true;
  }

  static read(text: string) {
    const words = text.split(' ');
    const intents = words.filter((word) => word in THESIS_POINTS.intents);
    return {
      intents,
      intent_scores: Object.fromEntries(intents.map((name) => [name, 0.9])),
      slots: words.includes('budget')
        ? [
            {
              name: 'total_price',
              raw: '2',
              clean: 2_000_000,
              unit: 'EGP',
              confidence: 0.9,
              source: 'model+rule',
            },
          ]
        : [],
      abstained: intents.length === 0,
      abstain_reason: intents.length === 0 ? 'low_confidence' : null,
      warnings: [],
      intent_provider: 'jev',
      intent_provider_version: 'jev-test',
      calibration_version: 'calibration-test',
      model_version: 'gpt-test',
      normalizer_version: 'normalizer-test',
      trace_id: 'tr_scoring',
    };
  }
}

describe('Lead scoring (Integration)', () => {
  const m1 = new FakeM1();
  let backend: TestBackend;
  let broker1: string;
  let broker2: string;
  let leader: string;
  let alexLeader: string;
  let nextMessage = 0;

  const api = (
    token: string,
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) =>
    request(backend.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const query = async (sql: string, values: unknown[] = []) =>
    (await backend.ownerPool.query(sql, values)).rows;

  const addLead = (id: string, assignee = 'usr-cairo-broker-1') =>
    query(
      `INSERT INTO leads (id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "brokerageId", "assignedToId", "assignedAt", "assignedManually", "createdAt", "updatedAt")
       SELECT $1, 'Scoring Test Lead', "phoneEncrypted", "phoneHash", 'QUALIFIED', 'MEDIUM',
         $2, $3, NOW(), true, NOW(), '2026-01-01'
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [id, CAIRO, assignee],
    );

  const addMessages = async (
    leadId: string,
    texts: string[],
    { hoursAgo = 0, direction = 'INBOUND' } = {},
  ) => {
    const at = new Date(Date.now() - hoursAgo * HOUR_MS).toISOString();
    for (const text of texts) {
      nextMessage += 1;
      await query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES ($1, $2, $3, 'usr-cairo-broker-1', 'WHATSAPP', $4::"ActivityDirection", $5, $6, $6)`,
        [
          `clh1scoremsg${String(nextMessage).padStart(12, '0')}`,
          CAIRO,
          leadId,
          direction,
          text,
          at,
        ],
      );
    }
  };

  const waitForEnd = async (token: string, runId: string) => {
    for (;;) {
      const { body } = await api(token, 'get', `/scoring-runs/${runId}`).expect(
        200,
      );
      if (body.status !== 'RUNNING') {
        return body;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };

  const press = async (token: string) => {
    const { body } = await api(token, 'post', '/scoring-runs').expect(202);
    expect(body.status).toBe('RUNNING');
    return waitForEnd(token, body.id as string);
  };

  const getScoring = async (token: string, leadId: string) =>
    (await api(token, 'get', `/leads/${leadId}`).expect(200)).body.scoring;

  beforeAll(async () => {
    backend = await startBackend({
      M1_URL: await m1.start(),
      M1_API_TOKEN: 'test-token',
      M1_TIMEOUT_MS: 500,
    });
    // Only the leads that a test adds are scored
    await query(`UPDATE leads SET "assignedToId" = NULL`);
    [broker1, broker2, leader, alexLeader] = await Promise.all(
      [
        'broker1.cairo@brokeriq.com',
        'broker2.cairo@brokeriq.com',
        'leader.cairo@brokeriq.com',
        'leader.alex@brokeriq.com',
      ].map(backend.login),
    );
  });

  afterEach(async () => {
    m1.respond = null;
    m1.texts.length = 0;
    await query(`DELETE FROM leads WHERE id LIKE 'clh1score%'`);
    await query(`DELETE FROM scoring_runs`);
    await query(`DELETE FROM scoring_rules`);
    await query(`DELETE FROM note_tags`);
    await query(
      `DELETE FROM notifications WHERE type IN ('BROKER_COMPLAINT', 'NOTE_TAG_WAITING')`,
    );
  });

  afterAll(async () => {
    await backend?.stop();
    await m1.stop();
  });

  describe('a press', () => {
    it("reads a broker's new messages, then scores only their own leads", async () => {
      await addLead(LEAD_1);
      await addLead(LEAD_2);
      await addLead(LEAD_3, 'usr-cairo-broker-2');
      await addMessages(LEAD_1, ['call_or_meeting_request'], { hoursAgo: 72 });
      await addMessages(LEAD_1, ['How can I help?'], {
        hoursAgo: 1,
        direction: 'OUTBOUND',
      });
      await addMessages(LEAD_3, ['price_inquiry']);
      // Typed on the site
      const logged = await api(broker1, 'post', `/leads/${LEAD_1}/activities`, {
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'viewing_request budget',
      }).expect(201);
      expect(logged.body.aiAnalysis.status).toBe('PENDING');
      expect(m1.texts).toEqual([]);

      const empty = await api(broker1, 'get', '/scoring-runs/latest').expect(
        200,
      );
      expect(empty.text).toBe('');
      const run = await press(broker1);
      expect(run).toMatchObject({
        status: 'COMPLETED',
        trigger: 'MANUAL',
        providers: { intents: 'jev-test', slots: 'gpt-test' },
        messages: { total: 2, read: 2, failed: 0, left: 0 },
        leads: { total: 2, scored: 2, notUpdated: 0 },
        error: null,
        finishedAt: expect.any(String),
      });
      expect([...m1.texts].sort()).toEqual([
        'call_or_meeting_request',
        'viewing_request budget',
      ]);

      // 40 + 30 viewing + 10 budget + 10 fast reply + 20 faded by 72 h (7.1)
      const { body } = await api(broker1, 'get', '/leads/my?bucket=HOT').expect(
        200,
      );
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        id: LEAD_1,
        score: 97,
        lastClientMessageAt: logged.body.occurredAt,
        scoring: {
          state: 'SCORED',
          score: 97,
          bucket: 'HOT',
          reasons: [
            { code: 'viewing_request', points: 30, activityId: logged.body.id },
            { code: 'detail_budget', points: 10 },
            { code: 'fast_reply', points: 10 },
          ],
          rulesVersion: 'm2-policy-1.1.0',
          pointsVersion: 0,
        },
      });
      expect(await getScoring(broker1, LEAD_2)).toMatchObject({
        state: 'NO_MESSAGES',
        score: null,
        bucket: null,
        reasons: [],
        trend: [],
      });
      expect(await getScoring(broker2, LEAD_3)).toBeNull();

      // Scoring is not an edit of the lead
      const [stored] = await query(
        `SELECT "updatedAt" = '2026-01-01' AS untouched FROM leads WHERE id = $1`,
        [LEAD_2],
      );
      expect(stored.untouched).toBe(true);
      // Stored scores never repeat what the client wrote
      const [{ features }] = await query(
        `SELECT features::text AS features FROM lead_scores WHERE "leadId" = $1`,
        [LEAD_1],
      );
      expect(features).toContain('viewing_request');
      expect(features).not.toContain('viewing_request budget');
    });

    it("scores the whole team for a team leader, and keeps each lead's history", async () => {
      await addLead(LEAD_1);
      await addLead(LEAD_2, 'usr-cairo-broker-2');
      await addLead(LEAD_3, 'usr-cairo-leader');
      await addMessages(LEAD_1, ['not_interested']);
      await addMessages(LEAD_2, ['price_inquiry']);

      const run = await press(leader);
      expect(run).toMatchObject({
        messages: { total: 2, read: 2 },
        leads: { total: 3, scored: 3 },
      });
      const { body } = await api(
        leader,
        'get',
        '/team/leads?sortBy=score',
      ).expect(200);
      expect(
        body.items.map((lead: any) => [
          lead.id,
          lead.scoring.score,
          lead.scoring.bucket,
        ]),
      ).toEqual([
        [LEAD_2, 50, 'WARM'],
        [LEAD_1, 10, 'COLD'],
        [LEAD_3, null, null],
      ]);
      const cold = await api(leader, 'get', '/team/leads?bucket=COLD').expect(
        200,
      );
      expect(cold.body.items.map((lead: any) => lead.id)).toEqual([LEAD_1]);

      // A broker sees the leader's run, another brokerage does not
      const latest = await api(broker2, 'get', '/scoring-runs/latest').expect(
        200,
      );
      expect(latest.body.id).toBe(run.id);
      await api(alexLeader, 'get', `/scoring-runs/${run.id}`).expect(404);

      // Nothing new to read: the next press only scores again
      await addMessages(LEAD_1, ['viewing_request']);
      m1.texts.length = 0;
      await press(broker1);
      expect(m1.texts).toEqual(['viewing_request']);
      const { trend } = await getScoring(leader, LEAD_1);
      expect(trend.map((point: any) => point.score)).toEqual([10, 40]);
    });

    it('is only for brokers and team leaders', async () => {
      const manager = await backend.login('sales.mgr.cairo@brokeriq.com');
      await api(manager, 'post', '/scoring-runs').expect(403);
      await request(backend.app.getHttpServer())
        .post('/api/v1/scoring-runs')
        .expect(401);
    });

    it('leaves closed leads alone, and scores "do not contact" as 0', async () => {
      await addLead(LEAD_1);
      await addLead(LEAD_2);
      await query(`UPDATE leads SET status = 'WON' WHERE id = $1`, [LEAD_2]);
      await addMessages(LEAD_1, ['stop']);
      await addMessages(LEAD_2, ['price_inquiry']);
      m1.respond = (_text, res) =>
        FakeM1.send(res, 200, {
          ...FakeM1.read('price_inquiry'),
          intents: ['opt_out'],
        });
      expect(await press(broker1)).toMatchObject({
        messages: { total: 1 },
        leads: { total: 1, scored: 1 },
      });
      expect(await getScoring(broker1, LEAD_1)).toMatchObject({
        state: 'DO_NOT_CONTACT',
        score: 0,
        bucket: 'COLD',
        reasons: [{ code: 'opt_out' }],
      });
    });

    it('says so when M1 is not set up', async () => {
      const app = await backend.startApp({ M1_URL: undefined });
      const res = await request(app.getHttpServer())
        .post('/api/v1/scoring-runs')
        .set('Authorization', `Bearer ${broker1}`)
        .expect(503);
      expect(res.body.code).toBe('AI_NOT_CONFIGURED');
    });
  });

  describe('two presses', () => {
    it('start one run: the second press gets the id of the first', async () => {
      await addLead(LEAD_1);
      await addMessages(LEAD_1, ['price_inquiry']);
      const waiting: (() => void)[] = [];
      m1.respond = (text, res) => {
        waiting.push(() => FakeM1.send(res, 200, FakeM1.read(text)));
        return true;
      };
      // The leader's team includes the broker, so their runs overlap
      const answers = await Promise.all([
        api(broker1, 'post', '/scoring-runs'),
        api(leader, 'post', '/scoring-runs'),
      ]);
      const started = answers.find(({ status }) => status === 202)!;
      const refused = answers.find(({ status }) => status === 409)!;
      expect(refused.body).toMatchObject({
        code: 'RUN_IN_PROGRESS',
        runId: started.body.id,
      });
      // The other broker's leads are free, unless the leader's run covers them
      const other = await api(broker2, 'post', '/scoring-runs');
      expect(other.status).toBe(started === answers[0] ? 202 : 409);

      m1.respond = null;
      for (const answer of waiting) answer();
      const run = await waitForEnd(leader, started.body.id as string);
      expect(run.status).toBe('COMPLETED');
      expect(m1.texts).toEqual(['price_inquiry']);
      if (other.status === 202) {
        await waitForEnd(broker2, other.body.id as string);
      }
    });

    it('closes a run whose server died, and starts a new one', async () => {
      await addLead(LEAD_1);
      const deadId = 'clh1scorerundead000000001';
      await query(
        `INSERT INTO scoring_runs (id, "brokerageId", trigger, "startedById", "assigneeIds", "heartbeatAt")
         VALUES ($1, $2, 'MANUAL', 'usr-cairo-broker-1', '{usr-cairo-broker-1}', $3)`,
        [deadId, CAIRO, new Date(Date.now() - 3 * 60_000).toISOString()],
      );
      const dead = { status: 'FAILED', error: 'interrupted' };
      const latest = await api(broker1, 'get', '/scoring-runs/latest').expect(
        200,
      );
      expect(latest.body).toMatchObject({ id: deadId, ...dead });

      expect((await press(broker1)).status).toBe('COMPLETED');
      const [row] = await query(
        `SELECT status, error FROM scoring_runs WHERE id = $1`,
        [deadId],
      );
      expect(row).toEqual(dead);
    });
  });

  it(`reads ${MESSAGES_PER_RUN} messages at most, and the next press reads the rest`, async () => {
    await addLead(LEAD_1);
    await addLead(LEAD_2);
    // The lead that wrote last goes first
    await addMessages(LEAD_1, ['price_inquiry', 'negotiation'], {
      hoursAgo: 5,
    });
    await addMessages(
      LEAD_2,
      Array.from({ length: MESSAGES_PER_RUN }, () => 'follow_up'),
    );
    expect(await press(broker1)).toMatchObject({
      messages: { total: 200, read: 200, failed: 0, left: 2 },
      leads: { total: 2, scored: 1, notUpdated: 1 },
    });
    expect(await getScoring(broker1, LEAD_1)).toBeNull();
    m1.texts.length = 0;
    expect(await press(broker1)).toMatchObject({
      messages: { total: 2, read: 2, left: 0 },
      leads: { scored: 2, notUpdated: 0 },
    });
    expect([...m1.texts].sort()).toEqual(['negotiation', 'price_inquiry']);
  });

  describe('when messages cannot be read', () => {
    it('keeps the old scores during an outage, and reads the messages later', async () => {
      await addLead(LEAD_1);
      await addLead(LEAD_2);
      await addMessages(LEAD_1, ['price_inquiry']);
      await press(broker1);
      await addMessages(
        LEAD_1,
        Array.from({ length: 40 }, () => 'viewing_request'),
      );

      m1.texts.length = 0;
      m1.respond = (_text, res) =>
        FakeM1.send(res, 503, { detail: 'provider_down' });
      expect(await press(broker1)).toMatchObject({
        status: 'COMPLETED',
        messages: { total: 40, read: 0, failed: 40 },
        leads: { total: 2, scored: 1, notUpdated: 1 },
        error: 'provider_down',
      });
      // It gave up early: 5 failures in a row, and what was already on its way
      expect(m1.texts.length).toBeLessThanOrEqual(20);
      expect((await getScoring(broker1, LEAD_1)).score).toBe(50);

      m1.respond = null;
      expect(await press(broker1)).toMatchObject({
        messages: { read: 40, failed: 0 },
        leads: { scored: 2 },
        error: null,
      });
      expect((await getScoring(broker1, LEAD_1)).score).toBe(80);
    });

    it('stops at once when the credit is gone', async () => {
      await addLead(LEAD_1);
      await addMessages(
        LEAD_1,
        Array.from({ length: 30 }, () => 'price_inquiry'),
      );
      m1.respond = (_text, res) =>
        FakeM1.send(res, 503, { detail: 'provider_out_of_credit' });
      expect(await press(broker1)).toMatchObject({
        messages: { read: 0, failed: 30 },
        error: 'provider_out_of_credit',
      });
      expect(m1.texts.length).toBeLessThanOrEqual(5);
    });

    it('scores without a message that failed for good, and lists it for review', async () => {
      await addLead(LEAD_1);
      await addLead(LEAD_2);
      await addMessages(LEAD_1, ['price_inquiry', 'broken']);
      await addMessages(LEAD_2, ['broken']);
      m1.respond = (text, res) =>
        text === 'broken' && FakeM1.send(res, 422, { detail: 'bad' });
      expect(await press(broker1)).toMatchObject({
        messages: { total: 3, read: 1, failed: 2 },
        leads: { scored: 2, notUpdated: 0 },
      });
      expect((await getScoring(broker1, LEAD_1)).score).toBe(50);
      expect(await getScoring(broker1, LEAD_2)).toMatchObject({
        state: 'NEEDS_REVIEW',
        score: null,
      });
      const { body } = await api(
        broker1,
        'get',
        `/leads/${LEAD_2}/ai-suggestions`,
      ).expect(200);
      expect(body).toMatchObject([
        { needsReview: true, abstainReason: 'processing_failed' },
      ]);
    });
  });

  it('counts the details of a message whose intent was not clear', async () => {
    await addLead(LEAD_1);
    await addMessages(LEAD_1, ['budget']);
    m1.respond = (text, res) =>
      FakeM1.send(res, 200, {
        ...FakeM1.read(text),
        abstain_reason: 'no_intent_above_threshold',
      });
    await press(broker1);
    expect(await getScoring(broker1, LEAD_1)).toMatchObject({
      score: 50,
      reasons: [{ code: 'detail_budget', points: 10 }],
    });
  });

  it("tells the team leader about a complaint once, and not about the leader's own", async () => {
    await addLead(LEAD_1);
    await addLead(LEAD_2, 'usr-cairo-leader');
    await addMessages(LEAD_1, ['broker_complaint']);
    await addMessages(LEAD_2, ['broker_complaint']);
    await press(leader);
    await press(leader);
    const alerts = async (token: string) =>
      (
        await api(token, 'get', '/notifications/my').expect(200)
      ).body.items.filter(
        ({ type }: { type: string }) => type === 'BROKER_COMPLAINT',
      );
    expect(await alerts(leader)).toMatchObject([{ lead: { id: LEAD_1 } }]);
    expect(await alerts(broker1)).toEqual([]);
    expect((await getScoring(leader, LEAD_1)).score).toBe(30);
  });

  it('finds a lead by what was said in its chat, when asked', async () => {
    await addLead(LEAD_1);
    await addMessages(LEAD_1, ['a Garden, please']);
    const find = async (rest: string) =>
      (await api(broker1, 'get', `/leads/my?search=garden${rest}`).expect(200))
        .body.items.length;
    expect(await find('')).toBe(0);
    expect(await find('&searchMessages=true')).toBe(1);
  });

  describe('agent notes', () => {
    const addNote = (token: string, body: object) =>
      api(token, 'post', `/leads/${LEAD_1}/activities`, {
        type: 'NOTE',
        ...body,
      });
    const scoreNow = async () => {
      await press(broker1);
      return getScoring(broker1, LEAD_1);
    };
    const customTags = async (token: string) =>
      (await api(token, 'get', '/note-tags').expect(200)).body.custom;
    const ownScore = {
      name: 'Rich uncle',
      description: 'A relative pays',
      points: 15,
      reason: 'They pay in cash',
    };

    it('move the score from the next press, until they are undone', async () => {
      await addLead(LEAD_1);
      await addMessages(LEAD_1, ['price_inquiry']);
      expect((await scoreNow()).score).toBe(50);
      await addNote(broker1, { content: 'Just a note' }).expect(201);
      expect((await scoreNow()).score).toBe(50);

      const note = await addNote(broker1, {
        readyTag: 'POSTPONED',
        content: 'After the summer',
      }).expect(201);
      expect(note.body).toMatchObject({
        content: 'After the summer',
        tag: { code: 'POSTPONED', status: 'ACTIVE' },
        user: { id: 'usr-cairo-broker-1' },
      });
      expect(await scoreNow()).toMatchObject({
        score: 35,
        reasons: [
          {
            code: 'note',
            points: -15,
            tagKey: 'POSTPONED',
            by: expect.any(String),
            activityId: note.body.id,
          },
          { code: 'price_inquiry' },
        ],
      });

      const undo = `/leads/${LEAD_1}/activities/${note.body.id}/undo`;
      await api(broker2, 'post', undo).expect(404);
      await api(leader, 'post', undo).expect(404);
      const undone = await api(broker1, 'post', undo).expect(200);
      expect(undone.body.undoneAt).toEqual(expect.any(String));
      const again = await api(broker1, 'post', undo).expect(200);
      expect(again.body.undoneAt).toBe(undone.body.undoneAt);
      expect((await scoreNow()).score).toBe(50);
    });

    it('do not count as a reply to the client', async () => {
      await addLead(LEAD_1);
      await addNote(broker1, { readyTag: 'MADE_AN_OFFER' }).expect(201);
      await addMessages(LEAD_1, ['other']);
      expect((await scoreNow()).score).toBe(55);
    });

    it('can have a tag that the AI matched, with no approval', async () => {
      await addLead(LEAD_1);
      const tag = {
        name: 'Waiting for bonus',
        description: 'timeline_postponement',
      };
      const match = await api(broker1, 'post', '/note-tags/match', tag).expect(
        200,
      );
      expect(match.body).toEqual({
        intent: 'timeline_postponement',
        sure: true,
        points: -15,
        available: true,
        similar: [],
        similarReady: 'POSTPONED',
      });
      const created = await api(broker1, 'post', '/note-tags', {
        ...tag,
        intent: match.body.intent,
      }).expect(201);
      expect(created.body).toMatchObject({ status: 'ACTIVE', points: -15 });
      await addNote(broker1, { noteTagId: created.body.id }).expect(201);
      expect((await scoreNow()).score).toBe(25);

      // The same name again, in other letters
      const twice = await api(broker2, 'post', '/note-tags', {
        ...tag,
        name: 'WAITING FOR BONUS',
      }).expect(409);
      expect(twice.body.code).toBe('TAG_EXISTS');
      const unsure = await api(broker2, 'post', '/note-tags/match', {
        name: 'Waiting for his bonus',
        description: 'something else',
      }).expect(200);
      expect(unsure.body).toMatchObject({
        intent: null,
        sure: false,
        points: 0,
        similar: [{ id: created.body.id }],
        similarReady: null,
      });
    });

    it('count own points only after the leader approves the tag, on every note', async () => {
      await addLead(LEAD_1);
      const { body: tag } = await api(broker1, 'post', '/note-tags', {
        ...ownScore,
        suggestedIntent: 'financing',
      }).expect(201);
      expect(tag).toMatchObject({
        status: 'WAITING',
        points: 0,
        ownPoints: 15,
      });
      await addNote(broker1, { noteTagId: tag.id }).expect(201);
      expect((await scoreNow()).state).toBe('NO_MESSAGES');

      const inbox = await api(leader, 'get', '/notifications/my').expect(200);
      expect(inbox.body.items[0]).toMatchObject({
        type: 'NOTE_TAG_WAITING',
        entityId: tag.id,
      });
      expect(await customTags(leader)).toMatchObject([
        { id: tag.id, closestIntent: 'financing', closestPoints: 10 },
      ]);
      const review = (token: string, body: object) =>
        api(token, 'patch', `/note-tags/${tag.id}`, body);
      await review(broker1, { status: 'ACTIVE' }).expect(403);
      await review(alexLeader, { status: 'ACTIVE' }).expect(404);
      await review(leader, { status: 'ACTIVE' }).expect(200);
      expect((await scoreNow()).score).toBe(55);
      // The leader can change it later, also to an intent
      const changed = await review(leader, {
        status: 'ACTIVE',
        intent: 'price_objection',
      }).expect(200);
      expect(changed.body).toMatchObject({ points: -5, ownPoints: null });
      expect((await scoreNow()).score).toBe(35);

      await api(broker1, 'delete', `/note-tags/${tag.id}`).expect(403);
      await api(leader, 'delete', `/note-tags/${tag.id}`).expect(204);
      expect(await customTags(broker1)).toEqual([]);
      expect((await scoreNow()).state).toBe('NO_MESSAGES');
      const timeline = await api(
        broker1,
        'get',
        `/leads/${LEAD_1}/timeline`,
      ).expect(200);
      expect(timeline.body.items[0].tag).toEqual({
        code: null,
        id: tag.id,
        name: 'Rich uncle',
        status: 'REMOVED',
      });
      await addNote(broker1, { noteTagId: tag.id }).expect(400);
    });

    it('keep a rejected tag at 0 points, and need no approval from the leader for their own', async () => {
      await addLead(LEAD_1);
      const { body: tag } = await api(
        broker1,
        'post',
        '/note-tags',
        ownScore,
      ).expect(201);
      await addNote(broker1, { noteTagId: tag.id }).expect(201);
      await api(leader, 'patch', `/note-tags/${tag.id}`, {
        status: 'REJECTED',
      }).expect(200);
      expect((await scoreNow()).state).toBe('NO_MESSAGES');
      const own = await api(leader, 'post', '/note-tags', {
        ...ownScore,
        name: 'Cash buyer',
      }).expect(201);
      expect(own.body).toMatchObject({ status: 'ACTIVE', points: 15 });
    });

    it('are refused with two sources, too many points, or a tag of another team', async () => {
      await addLead(LEAD_1);
      for (const wrong of [
        { ...ownScore, points: 21 },
        { ...ownScore, reason: undefined },
        { ...ownScore, intent: 'financing' },
        { ...ownScore, name: 'x'.repeat(41) },
      ]) {
        await api(broker1, 'post', '/note-tags', wrong).expect(400);
      }
      const { body: alexTag } = await api(
        alexLeader,
        'post',
        '/note-tags',
        ownScore,
      ).expect(201);
      expect(await customTags(broker1)).toEqual([]);
      await addNote(broker1, { noteTagId: alexTag.id }).expect(400);
      await addNote(broker1, {
        noteTagId: alexTag.id,
        readyTag: 'POSTPONED',
      }).expect(400);
      const cairo = backend.app.get(PrismaService).withTenant(CAIRO);
      expect(await cairo.noteTag.count()).toBe(0);
    });
  });

  describe('the points of a team', () => {
    const points = {
      ...THESIS_POINTS,
      intents: { ...THESIS_POINTS.intents, price_inquiry: 25 },
    };
    const save = (token: string, body: object) =>
      api(token, 'put', '/scoring-rules', body);

    it('start as the thesis points, and only the leader can change them', async () => {
      const first = await api(broker1, 'get', '/scoring-rules').expect(200);
      expect(first.body).toEqual({
        version: 0,
        points: THESIS_POINTS,
        thesisPoints: THESIS_POINTS,
        canEdit: false,
        savedAt: null,
        savedBy: null,
      });
      await save(broker1, { basedOnVersion: 0, points }).expect(403);

      const saved = await save(leader, { basedOnVersion: 0, points }).expect(
        200,
      );
      expect(saved.body).toMatchObject({
        version: 1,
        points,
        canEdit: true,
        savedBy: { id: 'usr-cairo-leader' },
      });
      const after = await api(broker1, 'get', '/scoring-rules').expect(200);
      expect(after.body).toMatchObject({ version: 1, points, canEdit: false });
      const alex = await api(alexLeader, 'get', '/scoring-rules').expect(200);
      expect(alex.body).toMatchObject({ version: 0, points: THESIS_POINTS });
    });

    it('score from the next press, without reading messages again', async () => {
      await addLead(LEAD_1);
      await addMessages(LEAD_1, ['price_inquiry']);
      await press(broker1);
      await save(leader, { basedOnVersion: 0, points }).expect(200);
      expect((await getScoring(broker1, LEAD_1)).score).toBe(50);

      m1.texts.length = 0;
      await press(broker1);
      expect(m1.texts).toEqual([]);
      expect(await getScoring(broker1, LEAD_1)).toMatchObject({
        score: 65,
        pointsVersion: 1,
      });
    });

    it('keep one version per change, also when two people save at once', async () => {
      const answers = await Promise.all([
        save(leader, { basedOnVersion: 0, points }),
        save(leader, {
          basedOnVersion: 0,
          points: { ...points, fastReply: 3 },
        }),
      ]);
      expect(answers.map(({ status }) => status)).toEqual(
        expect.arrayContaining([200, 409]),
      );
      const refused = answers.find(({ status }) => status === 409)!;
      expect(refused.body.code).toBe('RULES_CHANGED');

      const { body } = await api(leader, 'get', '/scoring-rules').expect(200);
      // The same points again are not a change
      const same = await save(leader, {
        basedOnVersion: 1,
        points: body.points,
      }).expect(200);
      expect(same.body.version).toBe(1);
      const back = await save(leader, {
        basedOnVersion: 1,
        points: THESIS_POINTS,
      }).expect(200);
      expect(back.body).toMatchObject({ version: 2, points: THESIS_POINTS });
    });

    it('are refused with every problem listed', async () => {
      const res = await save(leader, {
        basedOnVersion: 0,
        points: { ...points, fastReply: 51, bonus: 1 },
      }).expect(400);
      expect(res.body.message).toEqual([
        'points.bonus is not known',
        'points.fastReply must be a whole number from 0 to 50',
      ]);
    });

    it('cannot be changed or deleted in the database, or seen by another brokerage', async () => {
      await save(leader, { basedOnVersion: 0, points }).expect(200);
      const prisma = backend.app.get(PrismaService);
      const cairo = prisma.withTenant(CAIRO).scoringRules;
      expect(await cairo.count()).toBe(1);
      await expect(cairo.updateMany({ data: { version: 9 } })).rejects.toThrow(
        /permission denied/,
      );
      await expect(cairo.deleteMany()).rejects.toThrow(/permission denied/);

      await press(broker1);
      const alex = prisma.withTenant(ALEX);
      expect(await alex.scoringRules.count()).toBe(0);
      expect(await alex.scoringRun.count()).toBe(0);
      expect(await alex.leadScore.count()).toBe(0);
    });
  });
});
