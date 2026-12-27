import * as http from 'node:http';
import * as net from 'node:net';
import { THESIS_POINTS } from '../../src/scoring/scoring-points';

/**
 * Stands in for M1: a message that says "viewing_request budget" has the intent viewing_request
 * and a total price. A test can put another answer in `respond`.
 */
export class FakeM1 {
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
