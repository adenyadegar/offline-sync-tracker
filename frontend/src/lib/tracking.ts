/**
 * Keeping track of spending as a month goes: how fast it's going, how that
 * compares with the same point last month, and which card it went on. All of
 * it from the ledger on this device, so it works offline.
 */

import type { LocalEntry } from './types';

/** "2026-12" moved by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const [y = 1970, m = 1] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(month: string): number {
  const [y = 1970, m = 1] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function live(entries: LocalEntry[], month: string): LocalEntry[] {
  return entries.filter((e) => !e.deleted && e.fields.occurred_on.startsWith(month));
}

/**
 * Running total through each day of the month, in cents: index 0 is the end
 * of the 1st. Stops at `throughDay` (today, for the month in progress).
 */
export function cumulativeByDay(entries: LocalEntry[], month: string, throughDay?: number): number[] {
  const days = daysInMonth(month);
  const last = Math.min(days, throughDay ?? days);
  const perDay = new Array<number>(days).fill(0);
  for (const entry of live(entries, month)) {
    const day = Number(entry.fields.occurred_on.slice(8, 10));
    if (day >= 1 && day <= days) perDay[day - 1]! += entry.fields.amount_cents;
  }
  const out: number[] = [];
  let running = 0;
  for (let i = 0; i < last; i += 1) {
    running += perDay[i]!;
    out.push(running);
  }
  return out;
}

export interface Pace {
  spent: number;
  /** Days of the month that have happened (all of them, for a past month). */
  daysElapsed: number;
  days: number;
  perDay: number;
  /** Where the month ends up if it carries on like this; the total for a past month. */
  projected: number;
  /** Last month, up to the same day of the month (or all of it, for a past month). */
  lastMonthSoFar: number;
  inProgress: boolean;
}

/** `today` is YYYY-MM-DD; a month before it is complete, the month it's in is in progress. */
export function pace(entries: LocalEntry[], month: string, today: string): Pace {
  const days = daysInMonth(month);
  const inProgress = today.startsWith(month);
  const daysElapsed = inProgress ? Number(today.slice(8, 10)) : days;
  const spent = cumulativeByDay(entries, month, daysElapsed).at(-1) ?? 0;
  const previous = shiftMonth(month, -1);
  // The 31st of a 30-day month compares with the whole of the month before.
  const lastMonthSoFar =
    cumulativeByDay(entries, previous, Math.min(daysElapsed, daysInMonth(previous))).at(-1) ?? 0;
  const perDay = daysElapsed > 0 ? Math.round(spent / daysElapsed) : 0;
  return {
    spent,
    daysElapsed,
    days,
    perDay,
    projected: inProgress ? Math.round((spent / Math.max(daysElapsed, 1)) * days) : spent,
    lastMonthSoFar,
    inProgress,
  };
}

export interface CardSpend {
  /** The account label, or '' for expenses typed in without a card. */
  label: string;
  total: number;
  count: number;
}

/** The month's spending by the card it went on, biggest first. */
export function spendByCard(entries: LocalEntry[], month: string): CardSpend[] {
  const byLabel = new Map<string, CardSpend>();
  for (const entry of live(entries, month)) {
    const label = entry.fields.bank ?? '';
    const row = byLabel.get(label) ?? { label, total: 0, count: 0 };
    row.total += entry.fields.amount_cents;
    row.count += 1;
    byLabel.set(label, row);
  }
  return [...byLabel.values()].filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
}

/**
 * Expenses matching a search: every word has to appear somewhere in the
 * merchant, category, note or card - or match the amount ("4.20", "$12").
 */
export function searchEntries(entries: LocalEntry[], query: string): LocalEntry[] {
  const words = query.toLowerCase().replace(/[$,]/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((entry) => {
    const { merchant, category, note, bank, amount_cents } = entry.fields;
    const text = `${merchant} ${category} ${note} ${bank ?? ''}`.toLowerCase();
    const amount = (amount_cents / 100).toFixed(2);
    return words.every((word) => text.includes(word) || amount === word || amount.startsWith(`${word}.`));
  });
}
