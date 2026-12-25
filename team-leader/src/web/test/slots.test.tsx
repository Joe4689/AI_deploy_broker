import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, configureStorage, resetDb } from '@/core/api';
import { nowIso } from '@/core/logic/clock';
import type { ChatDetail, Lang } from '@/core/types';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { clearCache } from '../hooks/useResource';
import { initI18n } from '../i18n/i18n';

const detail = (name: ChatDetail['name'], value: ChatDetail['value'], patch: Partial<ChatDetail> = {}): ChatDetail => ({
  name,
  value,
  unit: null,
  words: 'كلام العميل',
  confidence: 0.9,
  needsReview: false,
  at: nowIso(),
  messageId: `message-${name}`,
  ...patch,
});

/** Opens a lead as the live site gives it: an empty profile, and what the client said. */
async function openBox(chatDetails: ChatDetail[], lang: Lang = 'en') {
  window.localStorage.clear();
  configureStorage(webStorage, lang);
  resetDb();
  initI18n(lang);
  const lead = await api.leads.get('lead-ahmed');
  vi.spyOn(api.leads, 'get').mockResolvedValue({ ...lead, slots: {}, chatDetails });
  render(<App />);
  act(() => {
    window.history.pushState(null, '', '/leads/lead-ahmed');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  return within(await screen.findByRole('region', { name: lang === 'en' ? "What he's looking for" : 'بيدوّر على إيه' }));
}

const rowOf = (box: Awaited<ReturnType<typeof openBox>>, label: string) => box.getByText(label).closest('li');

beforeEach(clearCache);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("What he's looking for", () => {
  it('shows every detail of the chat, with the rest behind See more', async () => {
    const box = await openBox([
      detail('total_price', 12_000_000, { unit: 'EGP', words: '12 مليون' }),
      detail('location', 'Sheikh Zayed'),
      detail('location', 'Maadi', { words: 'المعادي' }),
      detail('property_type', 'twin_house'),
      detail('payment_type', 'installments'),
      detail('delivery_date', 'immediate'),
      detail('project', 'O West'),
      detail('bedrooms', 5),
      detail('area_m2', { min: 180, max: 200 }, { unit: 'm2' }),
      detail('finishing', 'furnished'),
      detail('down_payment', 10, { unit: '%' }),
      detail('monthly_installment', 90_000, { unit: 'EGP', period: 'quarterly' }),
      detail('currency', 'EGP'),
      detail('meeting_datetime', '2026-12-26T17:00'),
      detail('features', 'garden'),
      detail('features', 'pool', { words: 'بسين' }),
      detail('floor', 'ground'),
      detail('levels', 2),
      detail('bathrooms', 4),
      detail('plan_years', { min: 7, max: 8 }, { unit: 'years' }),
      detail('purpose', 'rent_out'),
    ]);
    expect(rowOf(box, 'Budget')).toHaveTextContent('In the chat: \u2068EGP 12M\u2069');
    expect(rowOf(box, 'Budget')).toHaveTextContent('12 مليون');
    expect(rowOf(box, 'Area')).toHaveTextContent(/Sheikh Zayed.*Maadi/);
    expect(rowOf(box, 'Unit')).toHaveTextContent('Twin house');
    expect(rowOf(box, 'Payment')).toHaveTextContent('Installments');
    expect(rowOf(box, 'Delivery')).toHaveTextContent('Ready now');
    expect(box.queryByText('Bedrooms')).toBeNull();

    fireEvent.click(box.getByRole('button', { name: 'See more · 14 found' }));
    expect(rowOf(box, 'Project')).toHaveTextContent('O West');
    expect(rowOf(box, 'Bedrooms')).toHaveTextContent('5');
    expect(rowOf(box, 'Unit size')).toHaveTextContent('180 m² – 200 m²');
    expect(rowOf(box, 'Finishing')).toHaveTextContent('Furnished');
    expect(rowOf(box, 'Down payment')).toHaveTextContent('10%');
    expect(rowOf(box, 'Installment')).toHaveTextContent(/EGP 90K.* every 3 months/);
    expect(rowOf(box, 'Currency')).toHaveTextContent('EGP');
    expect(rowOf(box, 'Meeting time')).toHaveTextContent('Sat 26 Dec · 5:00 PM');

    expect(rowOf(box, 'Extras')).toHaveTextContent(/Garden.*Pool/);
    expect(rowOf(box, 'Floor')).toHaveTextContent('Ground');
    expect(rowOf(box, 'Levels in the unit')).toHaveTextContent('2');
    expect(rowOf(box, 'Bathrooms')).toHaveTextContent('4');
    expect(rowOf(box, 'Payment plan')).toHaveTextContent(/7 – 8.* years/);
    expect(rowOf(box, 'Purpose')).toHaveTextContent('To rent out');

    fireEvent.click(box.getByRole('button', { name: 'See less' }));
    expect(box.queryByText('Bedrooms')).toBeNull();
  });

  it('says what is not given yet, and marks a message that needs review', async () => {
    const box = await openBox([detail('bedrooms', 3, { needsReview: true })]);
    expect(rowOf(box, 'Payment')).toHaveTextContent('Not given yet');
    fireEvent.click(box.getByRole('button', { name: 'See more · 1 found' }));
    expect(rowOf(box, 'Project')).toHaveTextContent('Not given yet');
    expect(rowOf(box, 'Bedrooms')).toHaveTextContent(/confirm/i);
  });

  it('never rounds an amount the client said', async () => {
    const box = await openBox([
      detail('total_price', 1_250_000, { unit: 'EGP' }),
      detail('down_payment', 200_000, { unit: 'USD' }),
      detail('monthly_installment', 750, { unit: 'EGP' }),
    ]);
    expect(rowOf(box, 'Budget')).toHaveTextContent('1,250,000 EGP');
    fireEvent.click(box.getByRole('button', { name: /See more/ }));
    expect(rowOf(box, 'Down payment')).toHaveTextContent('200,000 USD');
    expect(rowOf(box, 'Installment')).toHaveTextContent('750 EGP');
  });

  it('speaks Arabic', async () => {
    const box = await openBox([detail('monthly_installment', 90_000, { unit: 'EGP', period: 'monthly' }), detail('plan_years', 8, { unit: 'years' })], 'ar');
    fireEvent.click(box.getByRole('button', { name: /أكتر/ }));
    expect(rowOf(box, 'القسط')).toHaveTextContent(/٩٠ ألف ج\.م.* كل شهر/);
    expect(rowOf(box, 'مدة التقسيط')).toHaveTextContent(/٨.* سنين/);
  });
});
