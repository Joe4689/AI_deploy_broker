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
    method: 'get' | 'post' | 'put',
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
    await query(`DELETE FROM ai_calls`);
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

      // 50 + 30 viewing + 10 budget + 10 fast reply + 20 faded by 72 h (7.1), at most 100
      const { body } = await api(broker1, 'get', '/leads/my?bucket=HOT').expect(
        200,
      );
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        id: LEAD_1,
        score: 100,
        lastClientMessageAt: logged.body.occurredAt,
        scoring: {
          state: 'SCORED',
          score: 100,
          bucket: 'HOT',
          reasons: [
            { code: 'viewing_request', points: 30, activityId: logged.body.id },
            { code: 'detail_budget', points: 10 },
            { code: 'fast_reply', points: 10 },
          ],
          rulesVersion: 'm2-policy-1.0.0',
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
        [LEAD_2, 60, 'WARM'],
        [LEAD_1, 20, 'COLD'],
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
      expect(trend.map((point: any) => point.score)).toEqual([20, 50]);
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
          intents: ['opt_out_or_complaint'],
        });
      expect(await press(broker1)).toMatchObject({
        messages: { total: 1 },
        leads: { total: 1, scored: 1 },
      });
      expect(await getScoring(broker1, LEAD_1)).toMatchObject({
        state: 'DO_NOT_CONTACT',
        score: 0,
        bucket: 'COLD',
        reasons: [{ code: 'opt_out_or_complaint' }],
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
      expect((await getScoring(broker1, LEAD_1)).score).toBe(60);

      m1.respond = null;
      expect(await press(broker1)).toMatchObject({
        messages: { read: 40, failed: 0 },
        leads: { scored: 2 },
        error: null,
      });
      expect((await getScoring(broker1, LEAD_1)).score).toBe(90);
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
      expect((await getScoring(broker1, LEAD_1)).score).toBe(60);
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
      expect((await getScoring(broker1, LEAD_1)).score).toBe(60);

      m1.texts.length = 0;
      await press(broker1);
      expect(m1.texts).toEqual([]);
      expect(await getScoring(broker1, LEAD_1)).toMatchObject({
        score: 75,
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

  describe('the cost of paid calls', () => {
    const JEV = 'typesafe/jev-1.16';
    const GPT = 'openai/gpt-6-luna';
    const costs = (from: string, to = from, token = leader) =>
      api(token, 'get', `/ai-costs?from=${from}&to=${to}`);
    const today = () =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format();
    const addCall = (calledAt: string, costUsd: number, brokerage = CAIRO) =>
      query(
        `INSERT INTO ai_calls (id, "brokerageId", model, "costUsd", "calledAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4)`,
        [brokerage, JEV, costUsd, calledAt],
      );

    it('is saved for messages that were read and for messages that failed', async () => {
      await addLead(LEAD_1);
      await addMessages(LEAD_1, ['price_inquiry', 'negotiation']);
      m1.respond = (text, res) =>
        text === 'negotiation'
          ? FakeM1.send(res, 504, {
              detail: 'provider_timeout',
              paid_calls: [
                { model: JEV, cost_usd: 0.00002 },
                { model: GPT, cost_usd: null },
              ],
            })
          : FakeM1.send(res, 200, {
              ...FakeM1.read(text),
              paid_calls: [
                { model: JEV, cost_usd: 0.00003 },
                { model: GPT, cost_usd: 0.0002 },
              ],
            });
      expect((await press(broker1)).messages).toMatchObject({
        read: 1,
        failed: 1,
      });

      // The failed message is tried twice in one run
      const { body } = await costs(today()).expect(200);
      expect(body.total.costUsd).toBeCloseTo(0.00027, 8);
      expect(body).toMatchObject({
        total: { calls: 6, callsWithoutCost: 2 },
        models: [
          { model: GPT, calls: 3, callsWithoutCost: 2 },
          { model: JEV, calls: 3, callsWithoutCost: 0 },
        ],
        days: [{ date: today(), calls: 6 }],
      });
    });

    it('counts whole days in Cairo, for one brokerage', async () => {
      await addCall('2026-12-23T21:59:59Z', 1); // 23 December, 23:59 in Cairo
      await addCall('2026-12-23T22:00:00Z', 2); // midnight
      await addCall('2026-12-25T21:59:59Z', 4);
      await addCall('2026-12-25T22:00:00Z', 8);
      await addCall('2026-12-24T12:00:00Z', 16, ALEX);

      const { body } = await costs('2026-12-24', '2026-12-25').expect(200);
      expect(body.total).toEqual({ costUsd: 6, calls: 2, callsWithoutCost: 0 });
      expect(body.days).toMatchObject([
        { date: '2026-12-24', costUsd: 2 },
        { date: '2026-12-25', costUsd: 4 },
      ]);
      expect(
        (await costs('2026-12-01', '2026-12-31', alexLeader)).body.total,
      ).toMatchObject({ costUsd: 16, calls: 1 });
      expect((await costs('2026-11-01').expect(200)).body).toEqual({
        total: { costUsd: 0, calls: 0, callsWithoutCost: 0 },
        models: [],
        days: [],
      });
    });

    it('is only for team leaders, and needs two real dates in order', async () => {
      await costs('2026-12-24', '2026-12-25', broker1).expect(403);
      await costs('2026-12-25', '2026-12-24').expect(400);
      await costs('2026-02-30', '2026-12-24').expect(400);
      await api(leader, 'get', '/ai-costs').expect(400);
    });

    it('cannot be changed or deleted by the application', async () => {
      await addCall('2026-12-24T12:00:00Z', 1);
      const { aiCall } = backend.app.get(PrismaService).withTenant(CAIRO);
      await expect(aiCall.updateMany({ data: { costUsd: 0 } })).rejects.toThrow(
        /permission denied/,
      );
      await expect(aiCall.deleteMany()).rejects.toThrow(/permission denied/);
    });
  });
});
