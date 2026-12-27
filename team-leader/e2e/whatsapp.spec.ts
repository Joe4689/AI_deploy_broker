import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../playwright.config.ts';

const API = 'http://localhost:3000/api/v1';

async function signIn(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByLabel('Email').fill('broker1.cairo@brokeriq.com');
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  let accessToken = '';
  // The API allows 5 sign-ins a minute, and the tests before this one use them
  await expect(async () => {
    const [login] = await Promise.all([page.waitForResponse('**/auth/login'), page.getByLabel('Password', { exact: true }).press('Enter')]);
    expect(login.status()).toBe(200);
    ({ accessToken } = (await login.json()) as { accessToken: string });
  }).toPass({ intervals: [10_000], timeout: 70_000 });
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return accessToken;
}

/** WhatsApp's side: what the phones do. */
async function phones(request: APIRequestContext, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const send = async (path: string, data?: object) => expect((await request.post(`${API}/whatsapp/simulated/${path}`, { headers, data })).ok()).toBe(true);
  const { items } = (await (await request.get(`${API}/leads/my?limit=50`, { headers })).json()) as { items: { id: string; fullName: string; phone: string }[] };
  const lead = (name: string) => {
    const found = items.find(({ fullName }) => fullName === name);
    if (!found) throw new Error(`No lead ${name}`);
    return found;
  };
  return { scan: () => send('scan'), send: (data: object) => send('messages', data), lead };
}

/** When the text is on the page, as the browser's own clock says. */
const shownAt = async (page: Page, text: string) => {
  const isShown = `document.querySelector('[aria-live="polite"]')?.textContent?.includes(${JSON.stringify(text)}) ? Date.now() : 0`;
  return (await page.waitForFunction<number>(isShown, undefined, { polling: 'raf', timeout: 10_000 })).jsonValue();
};

test('a broker connects WhatsApp, and messages, voice notes and scores appear by themselves', async ({ page, request }) => {
  test.setTimeout(120_000);
  const whatsapp = await phones(request, await signIn(page));
  const lead = whatsapp.lead('Sherif Radwan');

  await page.goto('/settings');
  const card = page.getByRole('region', { name: 'WhatsApp' });
  await card.getByRole('button', { name: 'Connect WhatsApp' }).click();
  await expect(card.getByRole('img', { name: 'WhatsApp QR code' })).toBeVisible();
  await whatsapp.scan();
  await expect(card.getByText(/^Connected · /)).toBeVisible();

  // A hidden number: the broker says once who it is
  await whatsapp.send({ hiddenId: '123456789012345', name: 'Unknown Mona', text: 'السلام عليكم' });
  await expect(card.getByText('Unknown Mona')).toBeVisible();
  await card.getByLabel('Pick a lead').selectOption({ label: 'Mona El-Sayed' });
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByText('Unknown Mona')).toHaveCount(0);

  await page.goto(`/chats/${lead.id}`);
  await expect(page.getByRole('textbox', { name: 'Write a message…' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Mona El-Sayed/ })).toContainText('السلام عليكم');

  const times: number[] = [];
  for (let i = 1; i <= 10; i += 1) {
    const text = `عايز اعاين الشقة بكرة، رسالة رقم ${i}`;
    const sentAt = Date.now();
    const [at] = await Promise.all([shownAt(page, text), whatsapp.send({ phone: lead.phone, text })]);
    times.push(at - sentAt);
  }
  // The report shows them: npx playwright test --reporter=html
  test.info().annotations.push({ type: 'From our server to the page, in ms', description: times.join(', ') });
  expect(Math.max(...times)).toBeLessThan(1000);
  const last = page.getByText('رسالة رقم 10').first();
  await expect(last).toBeInViewport();
  // Read and scored without a press on Score leads
  await expect(page.getByText('Visit request').first()).toBeVisible();

  await whatsapp.send({ phone: lead.phone, fromMe: true, text: 'تمام، بكرة الساعة 5' });
  await expect(page.getByText('تمام، بكرة الساعة 5').first()).toBeVisible();

  await whatsapp.send({ phone: lead.phone, voiceSeconds: 2 });
  await expect(page.getByText('Not transcribed yet')).toBeVisible();
  await page.getByRole('button', { name: 'Play voice note' }).click();
  await expect(page.getByRole('button', { name: 'Pause voice note' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play voice note' })).toBeVisible();
});
