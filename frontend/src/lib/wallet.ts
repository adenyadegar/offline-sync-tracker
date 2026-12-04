/**
 * The wallet: connected accounts shown as cards, and which expenses belong to
 * each. An imported (or matched) expense carries its account's label in the
 * `bank` field - "Scotiabank ••3333" - so a card's activity is worked out on
 * the device from the ledger, and shows with no signal.
 */

import type { Account, WalletLayout } from './bank';
import type { LocalEntry } from './types';

/** Card faces. Deep enough that white text stays readable on every one. */
export const CARD_THEMES = 8;

/** The label this account's expenses carry, as the server makes it (banking.account_label). */
export function accountLabel(account: Pick<Account, 'label' | 'institution' | 'mask'>): string {
  if (account.label) return account.label;
  const label = account.mask ? `${account.institution} ••${account.mask}` : account.institution || 'Bank';
  return label.slice(0, 60);
}

/** The same card always gets the same face, here and on the Spending tab. */
export function cardTheme(label: string): number {
  let hash = 2166136261;
  for (let i = 0; i < label.length; i += 1) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % CARD_THEMES;
}

export function accountKey(account: Account): string {
  return account.account_id || `${account.item_id}:${account.name}:${account.mask}`;
}

const KIND_ORDER = ['credit', 'depository', 'investment', 'brokerage', 'loan'];

/** Cards first (the ones you spend on), then bank accounts, investments, loans. */
export function walletOrder(accounts: Account[]): Account[] {
  const rank = (a: Account) => {
    const i = KIND_ORDER.indexOf(a.type);
    return i === -1 ? KIND_ORDER.length : i;
  };
  return [...accounts].sort((a, b) => rank(a) - rank(b) || b.current_cents - a.current_cents);
}

/**
 * The wallet as its owner arranged it: cards in their saved order (any added
 * since go after, in the usual order), with hidden ones set apart.
 */
export function arrange(accounts: Account[], layout?: WalletLayout | null): { shown: Account[]; hidden: Account[] } {
  const base = walletOrder(accounts);
  const order = layout?.order ?? [];
  const rank = (a: Account) => {
    const saved = order.indexOf(accountKey(a));
    return saved === -1 ? order.length + base.indexOf(a) : saved;
  };
  const sorted = [...base].sort((a, b) => rank(a) - rank(b));
  const hidden = new Set(layout?.hidden ?? []);
  return {
    shown: sorted.filter((a) => !hidden.has(accountKey(a))),
    hidden: sorted.filter((a) => hidden.has(accountKey(a))),
  };
}

export function kindLabel(account: Pick<Account, 'type' | 'subtype'>): string {
  const sub = (account.subtype || '').toLowerCase();
  if (account.type === 'credit') return 'Credit';
  if (account.type === 'loan') return sub === 'mortgage' ? 'Mortgage' : 'Loan';
  if (account.type === 'investment' || account.type === 'brokerage') return 'Investing';
  if (sub === 'savings') return 'Savings';
  if (sub === 'checking' || sub === 'chequing') return 'Chequing';
  if (sub) return sub.charAt(0).toUpperCase() + sub.slice(1);
  return 'Account';
}

/** How much of a card's limit is used, 0-1; null when it isn't a card with a limit. */
export function utilisation(account: Account): number | null {
  if (!account.owed || !account.limit_cents || account.limit_cents <= 0) return null;
  return Math.max(0, account.current_cents) / account.limit_cents;
}

/** What can still be spent: the bank's own figure, or the limit less what's owed. */
export function availableCents(account: Account): number | null {
  if (account.available_cents !== null && account.available_cents !== undefined) return account.available_cents;
  if (account.owed && account.limit_cents) return account.limit_cents - account.current_cents;
  return null;
}

/** This account's expenses, newest first (entries arrive already sorted). */
export function entriesForAccount(entries: LocalEntry[], account: Account): LocalEntry[] {
  const label = accountLabel(account);
  return entries.filter((entry) => !entry.deleted && entry.fields.bank === label);
}
