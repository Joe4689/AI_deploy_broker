import { expect, test, type Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../playwright.config.ts';

// The API allows 5 sign-ins a minute, so the tests share them
async function signIn(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(`${user}@brokeriq.com`);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation').first()).toBeVisible();
}

async function press(page: Page) {
  await page.getByRole('button', { name: 'Score leads' }).click();
  await expect(page.getByText(/^Last scored/)).toBeVisible({ timeout: 20_000 });
}

const row = (page: Page, lead: string) => page.getByRole('row').filter({ hasText: lead });

test('a broker logs a client message, presses Score leads and sees why', async ({ page }) => {
  await signIn(page, 'broker1.cairo');
  await page.goto('/leads');
  await expect(row(page, 'Mona El-Sayed')).toContainText('Not scored yet');

  await page.goto('/chats/clh1cairo0001000000000011');
  await page.getByRole('button', { name: 'Log client message' }).click();
  await page.getByPlaceholder('Paste or type what the client sent…').fill('عايز اعاين الشقة بكرة، ميزانيتي 9 مليون، 3 اوض والقسط 90 الف ربع سنوي، وعايز جنينة');
  await page.getByRole('button', { name: 'Log message' }).click();
  await expect(page.getByText('It is read the next time leads are scored.')).toBeVisible();

  await page.goto('/leads');
  await press(page);
  await expect(page.getByText(/new messages read: [1-9]/)).toBeVisible();
  await expect(page.getByText('Not scored yet')).toHaveCount(0);
  await expect(row(page, 'Youssef El-Masry')).toContainText('Hot');
  await expect(row(page, 'Sherif Radwan')).toContainText('Cold');

  // A second press has nothing new to read
  await page.getByRole('button', { name: 'Score leads' }).click();
  await expect(page.getByText(/new messages read: 0/)).toBeVisible({ timeout: 20_000 });

  await page.goto('/leads/clh1cairo0001000000000011');
  await expect(page.getByText(/^Visit request · /).first()).toBeVisible();
  await expect(page.getByText('Gave a budget').first()).toBeVisible();

  const box = page.getByRole('region', { name: "What he's looking for" });
  await expect(box.getByText(/In the chat: .*EGP 9M/)).toBeVisible();
  await box.getByRole('button', { name: /^See more/ }).click();
  await expect(box.getByRole('listitem').filter({ hasText: 'Bedrooms' })).toContainText('3');
  await expect(box.getByRole('listitem').filter({ hasText: 'Installment' }).last()).toContainText('every 3 months');
  await expect(box.getByRole('listitem').filter({ hasText: 'Extras' })).toContainText('Garden');
});

test("a team leader scores the team, changes the team's points and hears about a complaint", async ({ page }) => {
  await signIn(page, 'leader.cairo');
  await page.goto('/team/leads');
  await press(page);
  await expect(row(page, 'Omar Abdelrahman')).toContainText('Hot');
  await expect(row(page, 'Sherif Radwan')).toContainText('Cold');
  // The last in the list, on page 2
  await page.goto('/team/leads?q=Tarek+Ezzat');
  await expect(row(page, 'Tarek Ezzat')).toContainText('Do not contact');

  await page.goto('/points');
  await page.getByRole('spinbutton', { name: 'Not interested' }).fill('0');
  await page.getByRole('button', { name: 'Save points' }).click();
  await expect(page.getByText('Points saved')).toBeVisible();
  await expect(page.getByText(/version 1$/)).toBeVisible();

  // Old scores stay until the next press
  await page.goto('/team/leads');
  await expect(row(page, 'Sherif Radwan')).toContainText('Cold');
  await page.getByRole('button', { name: 'Score leads' }).click();
  await expect(row(page, 'Sherif Radwan')).toContainText('Warm', { timeout: 20_000 });

  // Mona complained in her chat
  await page.reload();
  await page.getByRole('button', { name: /notifications/i }).click();
  await expect(page.getByText(/Mona El-Sayed/).first()).toBeVisible();
  await page.keyboard.press('Escape');

  // An older message, not the last one of the chat
  await page.goto('/chats');
  await page.getByPlaceholder('Search chats').fill('المطور');
  await expect(page.getByRole('link', { name: /Nader Seif/ })).toBeVisible();
  await page.getByPlaceholder('Search chats').fill('مفيش حاجة زي دي');
  await expect(page.getByText('No chats match')).toBeVisible();
});

test('a broker sees the points but cannot change them', async ({ page }) => {
  await signIn(page, 'broker2.cairo');
  await page.goto('/points');
  await expect(page.getByText('Not interested')).toBeVisible();
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save points' })).toHaveCount(0);
});

test('a broker tags a note, and the team leader approves the tag', async ({ page, browser }) => {
  await signIn(page, 'broker1.cairo');
  await page.goto('/leads/clh1cairo0001000000000005?tab=notes');
  await page.getByRole('button', { name: 'New tag' }).click();
  await page.getByLabel('Tag name').fill('Sold the old flat');
  await page.getByLabel('What it means').fill('The money is ready now');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /Set your own points/ }).click();
  await page.getByRole('spinbutton', { name: 'Points' }).fill('12');
  await page.getByLabel('Why these points?').fill('Can pay in cash');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('button', { name: /^Sold the old flat/, pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Sold the old flat' })).toContainText('Amr Hassan');

  const leader = await browser.newPage();
  await signIn(leader, 'leader.cairo');
  await leader.getByRole('button', { name: /notifications/i }).click();
  await leader.getByText(/Sold the old flat/).click();
  const tag = leader.getByRole('listitem', { name: 'Sold the old flat' });
  await expect(tag).toContainText(/Amr Hassan asks for .*\+12/);
  await tag.getByRole('button', { name: 'Approve' }).click();
  await expect(tag.getByText('Waiting for approval')).toHaveCount(0);

  await page.goto('/leads');
  await press(page);
  await page.goto('/leads/clh1cairo0001000000000005');
  await expect(page.getByText(/Sold the old flat.* · note by Amr Hassan/).first()).toBeVisible();
  await leader.close();
});
