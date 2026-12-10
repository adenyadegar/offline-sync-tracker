import { useEffect, useSyncExternalStore } from 'react';

import { engine } from '../engine';
import { announceBankChange, bankStatus, refreshBanks, type Imported } from '../lib/bank';

/**
 * Keeping the bank side fresh. Mounted once for the whole signed-in app, so
 * it runs whichever tab is showing:
 *
 * - asks the server to check the banks when the app opens or comes back to
 *   the front, and every few minutes while it stays open;
 * - `checkBanksNow` does it on request (pull to refresh, the wallet's button);
 * - when the ledger pulls in a charge the server imported by itself (Plaid's
 *   webhook), balances and the rest are fetched again straight away.
 *
 * How fresh it can get is the bank's call: Plaid checks most banks a few
 * times a day and tells the server the moment it has something; this makes
 * sure that reaches the screen without waiting for the next app open.
 *
 * Also re-reads each bank's history once whenever the import learns something
 * new (finer categories, spotting transfers), so earlier imports get it too.
 */

// Automatic checks: no closer together than this...
const MIN_GAP_MS = 60_000;
// ...and this often while the app is open and in front.
const CHECK_EVERY_MS = 3 * 60_000;
// Asked for by hand: still not twice in a few seconds.
const MANUAL_GAP_MS = 5_000;
// Bumped when the import learns something earlier imports should get too.
const RESORT_VERSION = 'transfers-v2';

export function changedAnything(imported: Imported | null): boolean {
  if (!imported) return false;
  const { added, matched, updated, removed, transfers = 0 } = imported;
  return added + matched + updated + removed + transfers > 0;
}

function resortedKey(userId: string): string {
  return `tally:resorted:${RESORT_VERSION}:${userId}`;
}

function needsResort(userId: string): boolean {
  try {
    return localStorage.getItem(resortedKey(userId)) === null;
  } catch {
    return false; // can't remember it was done, so don't redo it on every open
  }
}

// -- what the last check did, for showing "checking..." and "updated 2m ago" ------

export interface BankCheck {
  checking: boolean;
  /** When a check last finished, in ms; null before the first. */
  lastCheckedAt: number | null;
  /** False once the server has said it has no banks to check. */
  hasBanks: boolean | null;
  lastError: string | null;
}

let check: BankCheck = { checking: false, lastCheckedAt: null, hasBanks: null, lastError: null };
const listeners = new Set<() => void>();

function setCheck(patch: Partial<BankCheck>): void {
  check = { ...check, ...patch };
  for (const listener of listeners) listener();
}

export function useBankCheck(): BankCheck {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => check,
  );
}

let currentUser: string | null = null;
let running: Promise<void> | null = null;
let lastStarted = 0;

async function runCheck(userId: string, force: boolean): Promise<void> {
  setCheck({ checking: true, lastError: null });
  try {
    const status = await bankStatus();
    const hasBanks = status.configured && status.items.length > 0;
    setCheck({ hasBanks });
    if (!hasBanks) return;
    const resort = needsResort(userId);
    // A big import arrives over several requests: show each part as it lands.
    const result = await refreshBanks(force, resort, (round) => {
      if (changedAnything(round.imported)) void engine.sync();
      announceBankChange();
    });
    if (resort) {
      try {
        localStorage.setItem(resortedKey(userId), new Date().toISOString());
      } catch {
        /* tried once; fine */
      }
    }
    if (changedAnything(result.imported)) void engine.sync();
    announceBankChange();
  } catch (error) {
    // Offline, or the bank service is down: the next check tries again.
    setCheck({ lastError: error instanceof Error ? error.message : 'Could not reach the bank.' });
  } finally {
    setCheck({ checking: false, lastCheckedAt: Date.now() });
  }
}

function checkBanks(force: boolean): Promise<void> {
  const userId = currentUser;
  if (!userId || !navigator.onLine) return Promise.resolve();
  if (running) return running;
  if (Date.now() - lastStarted < (force ? MANUAL_GAP_MS : MIN_GAP_MS)) return Promise.resolve();
  lastStarted = Date.now();
  running = runCheck(userId, force).finally(() => {
    running = null;
  });
  return running;
}

/** Ask every connected bank for anything new, now. Resolves when the answer is in. */
export function checkBanksNow(): Promise<void> {
  return checkBanks(true);
}

/** The newest change the server's bank import made, as far as this device has pulled. */
function latestBankChange(): string {
  let latest = '';
  for (const entry of engine.getSnapshot().entries) {
    if (entry.updatedBy === 'bank' && entry.updatedAt > latest) latest = entry.updatedAt;
  }
  return latest;
}

export function useBankSync(userId: string): void {
  useEffect(() => {
    currentUser = userId;
    lastStarted = 0;
    void checkBanks(false);

    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkBanks(false);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkBanks(false);
    }, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    // Charges the server brought in on its own reach the ledger on its next
    // pull; when one does, balances have moved too.
    let seen = latestBankChange();
    let pending: number | undefined;
    const unsubscribe = engine.subscribe(() => {
      const latest = latestBankChange();
      if (latest <= seen) return;
      seen = latest;
      window.clearTimeout(pending);
      pending = window.setTimeout(announceBankChange, 800);
    });

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(pending);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      unsubscribe();
      if (currentUser === userId) currentUser = null;
    };
  }, [userId]);
}
