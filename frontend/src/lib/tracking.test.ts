import { describe, expect, it } from 'vitest';

import type { Account } from './bank';
import { cumulativeByDay, daysInMonth, pace, searchEntries, shiftMonth, spendByCard } from './tracking';
import type { Fields, LocalEntry } from './types';
import {
  accountLabel,
  arrange,
  availableCents,
  cardTheme,
  entriesForAccount,
  utilisation,
  walletOrder,
} from './wallet';

function entry(id: string, fields: Partial<Fields>, deleted = false): LocalEntry {
  const full: Fields = {
    occurred_on: '2026-12-01',
    amount_cents: 0,
    category: 'other',
    merchant: '',
    note: '',
    bank: '',
    ...fields,
  };
  return {
    id,
    fields: full,
    deleted,
    rev: 1,
    serverFields: full,
    updatedAt: '2026-12-01T00:00:00Z',
    updatedBy: 'bank',
    pendingOps: 0,
    pendingFields: [],
    isNew: false,
    hasConflict: false,
  };
}

function account(overrides: Partial<Account>): Account {
  return {
    item_id: 'item-1',
    account_id: 'acc-1',
    label: '',
    status: 'ok',
    institution: 'Scotiabank',
    name: 'Visa',
    mask: '3333',
    type: 'credit',
    subtype: 'credit card',
    owed: true,
    current_cents: 0,
    available_cents: null,
    limit_cents: null,
    currency: 'CAD',
    as_of: null,
    ...overrides,
  };
}

describe('months', () => {
  it('moves across year ends and knows month lengths', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-12')).toBe(31);
  });
});

describe('pace', () => {
  const entries = [
    entry('a', { occurred_on: '2026-12-01', amount_cents: 1000 }),
    entry('b', { occurred_on: '2026-12-03', amount_cents: 2000 }),
    entry('gone', { occurred_on: '2026-12-02', amount_cents: 9999 }, true),
    entry('c', { occurred_on: '2026-11-02', amount_cents: 500 }),
    entry('d', { occurred_on: '2026-11-20', amount_cents: 7000 }),
  ];

  it('adds up each day as a running total, skipping deleted entries', () => {
    expect(cumulativeByDay(entries, '2026-12', 4)).toEqual([1000, 1000, 3000, 3000]);
    expect(cumulativeByDay(entries, '2026-11')).toHaveLength(30);
  });

  it('projects the month in progress and compares with the same point last month', () => {
    const p = pace(entries, '2026-12', '2026-12-03');
    expect(p.inProgress).toBe(true);
    expect(p.spent).toBe(3000);
    expect(p.perDay).toBe(1000);
    expect(p.projected).toBe(31_000);
    // November up to the 3rd, not all of November.
    expect(p.lastMonthSoFar).toBe(500);
  });

  it('treats a past month as finished', () => {
    const p = pace(entries, '2026-11', '2026-12-03');
    expect(p.inProgress).toBe(false);
    expect(p.daysElapsed).toBe(30);
    expect(p.projected).toBe(7500);
  });

  it('compares the 31st with the whole of a shorter month before it', () => {
    const p = pace(entries, '2026-12', '2026-12-31');
    expect(p.lastMonthSoFar).toBe(7500);
  });
});

describe('spending by card', () => {
  it('groups by account label, with typed-in expenses on their own', () => {
    const rows = spendByCard(
      [
        entry('a', { amount_cents: 1000, bank: 'Scotiabank ••3333' }),
        entry('b', { amount_cents: 500, bank: 'Scotiabank ••3333' }),
        entry('c', { amount_cents: 700 }),
        entry('old', { occurred_on: '2026-11-30', amount_cents: 99, bank: 'Scotiabank ••3333' }),
      ],
      '2026-12',
    );
    expect(rows).toEqual([
      { label: 'Scotiabank ••3333', total: 1500, count: 2 },
      { label: '', total: 700, count: 1 },
    ]);
  });
});

describe('search', () => {
  const entries = [
    entry('a', { merchant: 'Kaffi', category: 'eating out', amount_cents: 420 }),
    entry('b', { merchant: 'Coop', category: 'groceries', amount_cents: 9900, bank: 'TD ••1234' }),
    entry('c', { merchant: 'Coop', category: 'groceries', amount_cents: 1250, note: 'birthday cake' }),
  ];

  it('matches words anywhere and amounts exactly', () => {
    expect(searchEntries(entries, 'coop').map((e) => e.id)).toEqual(['b', 'c']);
    expect(searchEntries(entries, 'coop cake').map((e) => e.id)).toEqual(['c']);
    expect(searchEntries(entries, 'td').map((e) => e.id)).toEqual(['b']);
    expect(searchEntries(entries, '$4.20').map((e) => e.id)).toEqual(['a']);
    expect(searchEntries(entries, '99').map((e) => e.id)).toEqual(['b']);
    expect(searchEntries(entries, '  ')).toHaveLength(3);
  });
});

describe('wallet', () => {
  it('labels an account the way the server labels its expenses', () => {
    expect(accountLabel(account({}))).toBe('Scotiabank ••3333');
    expect(accountLabel(account({ label: 'From server' }))).toBe('From server');
    expect(accountLabel(account({ mask: '' }))).toBe('Scotiabank');
  });

  it('finds a card’s expenses by its label', () => {
    const entries = [
      entry('mine', { bank: 'Scotiabank ••3333' }),
      entry('other card', { bank: 'Scotiabank ••4444' }),
      entry('deleted', { bank: 'Scotiabank ••3333' }, true),
    ];
    expect(entriesForAccount(entries, account({})).map((e) => e.id)).toEqual(['mine']);
  });

  it('works out utilisation and what is left to spend', () => {
    const visa = account({ current_cents: 64055, limit_cents: 500000 });
    expect(utilisation(visa)).toBeCloseTo(0.1281, 3);
    expect(availableCents(visa)).toBe(500000 - 64055);
    expect(utilisation(account({ owed: false, type: 'depository' }))).toBeNull();
    expect(availableCents(account({ available_cents: 1200 }))).toBe(1200);
  });

  it('follows the saved order, with new cards after and hidden ones apart', () => {
    const accounts = [
      account({ account_id: 'loan', type: 'loan' }),
      account({ account_id: 'chq', type: 'depository' }),
      account({ account_id: 'visa', type: 'credit' }),
      account({ account_id: 'new-card', type: 'credit', current_cents: 10 }),
    ];
    const keys = (list: Account[]) => list.map((a) => a.account_id);
    expect(keys(arrange(accounts, null).shown)).toEqual(['new-card', 'visa', 'chq', 'loan']);
    const { shown, hidden } = arrange(accounts, { order: ['chq', 'loan', 'visa'], hidden: ['loan'] });
    expect(keys(shown)).toEqual(['chq', 'visa', 'new-card']);
    expect(keys(hidden)).toEqual(['loan']);
  });

  it('puts cards first and keeps a card’s face the same everywhere', () => {
    const order = walletOrder([
      account({ account_id: 'loan', type: 'loan' }),
      account({ account_id: 'chq', type: 'depository' }),
      account({ account_id: 'visa', type: 'credit' }),
    ]).map((a) => a.account_id);
    expect(order).toEqual(['visa', 'chq', 'loan']);
    expect(cardTheme('Scotiabank ••3333')).toBe(cardTheme('Scotiabank ••3333'));
    expect(cardTheme('x')).toBeGreaterThanOrEqual(0);
  });
});
