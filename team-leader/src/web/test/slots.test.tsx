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
  extractionKind: 'explicit',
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
  it('shows every detail that the client gave, and what is missing behind See more', async () => {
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

    expect(box.queryByText('Price per meter')).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'See more' }));
    expect(rowOf(box, 'Price per meter')).toHaveTextContent('Not given yet');
    fireEvent.click(box.getByRole('button', { name: 'See less' }));
    expect(box.queryByText('Price per meter')).toBeNull();
    expect(rowOf(box, 'Project')).toHaveTextContent('O West');
  });

  it('shows what the client refuses, open ranges and the newer details', async () => {
    const box = await openBox([
      detail('excluded', '6th of October', { kind: 'location' }),
      detail('excluded', 'ground', { kind: 'floor', words: 'بلاش أرضي' }),
      detail('property_type', 'other', { words: 'مخزن' }),
      detail('bedrooms', { min: 4, max: null }),
      detail('outdoor_area_m2', 60, { unit: 'm2' }),
      detail('price_per_m2', 45_000, { unit: 'EGP' }),
      detail('resale_over', 700_000, { unit: 'EGP' }),
      detail('delivery_date', 'near'),
      detail('features', 'outside_compound'),
      detail('finishing', 'unfinished'),
    ]);
    expect(rowOf(box, 'Does not want')).toHaveTextContent(/6th of October.*Ground/);
    expect(rowOf(box, 'Unit')).toHaveTextContent('مخزن');
    expect(rowOf(box, 'Bedrooms')).toHaveTextContent('4 or more');
    expect(rowOf(box, 'Garden, roof or terrace size')).toHaveTextContent('60 m²');
    expect(rowOf(box, 'Price per meter')).toHaveTextContent('EGP 45K');
    expect(rowOf(box, 'Over on a resale')).toHaveTextContent('EGP 700K');
    expect(rowOf(box, 'Delivery')).toHaveTextContent('Soon');
    expect(rowOf(box, 'Extras')).toHaveTextContent('Outside a compound');
    expect(rowOf(box, 'Finishing')).toHaveTextContent('Not finished');
  });

  it('labels what the client did not say outright', async () => {
    const box = await openBox([
      detail('bedrooms', 3, { extractionKind: 'inferred', words: 'عندي ولدين وبنت' }),
      detail('total_price', 5_000_000, { unit: 'EGP', extractionKind: 'calculated', words: '5' }),
      detail('project', 'O West'),
    ]);
    expect(rowOf(box, 'Bedrooms')).toHaveTextContent(/Understood from their words/);
    expect(rowOf(box, 'Budget')).toHaveTextContent(/Calculated, check it/);
    expect(rowOf(box, 'Project')).not.toHaveTextContent(/check it/);
  });

  it('says what is not given yet, and marks a message that needs review', async () => {
    const box = await openBox([detail('bedrooms', 3, { needsReview: true })]);
    expect(rowOf(box, 'Payment')).toHaveTextContent('Not given yet');
    expect(rowOf(box, 'Bedrooms')).toHaveTextContent(/confirm/i);
    fireEvent.click(box.getByRole('button', { name: 'See more' }));
    expect(rowOf(box, 'Project')).toHaveTextContent('Not given yet');
  });

  it('never rounds an amount the client said', async () => {
    const box = await openBox([
      detail('total_price', 1_250_000, { unit: 'EGP' }),
      detail('down_payment', 200_000, { unit: 'USD' }),
      detail('monthly_installment', 750, { unit: 'EGP' }),
    ]);
    expect(rowOf(box, 'Budget')).toHaveTextContent('1,250,000 EGP');
    expect(rowOf(box, 'Down payment')).toHaveTextContent('200,000 USD');
    expect(rowOf(box, 'Installment')).toHaveTextContent('750 EGP');
  });

  it('speaks Arabic', async () => {
    const box = await openBox([detail('monthly_installment', 90_000, { unit: 'EGP', period: 'monthly' }), detail('plan_years', 8, { unit: 'years' })], 'ar');
    expect(rowOf(box, 'القسط')).toHaveTextContent(/٩٠ ألف ج\.م.* كل شهر/);
    expect(rowOf(box, 'مدة التقسيط')).toHaveTextContent(/٨.* سنين/);
  });
});
