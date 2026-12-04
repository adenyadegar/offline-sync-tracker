import { useMemo, useState } from 'react';

import { useBankData } from '../hooks/useBankData';
import { fetchOddCharges, type OddCharge } from '../lib/bank';
import { formatDay, formatMoney } from '../lib/format';
import type { LocalEntry } from '../lib/types';
import { MiniCard } from './EntryList';

/**
 * "Worth a look": recent bank charges much bigger than usual at their
 * merchant, or seemingly charged twice. The server finds them (odd.py); this
 * shows the ones still in the ledger that haven't been waved through.
 *
 * "Looks fine" is remembered on this device. Deleting the extra copy of a
 * double clears it too, since the pair is gone.
 */

export function dismissedKey(userId: string): string {
  return `tally:odd-dismissed:${userId}`;
}

function readDismissed(userId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(dismissedKey(userId)) ?? '[]') as string[];
  } catch {
    return [];
  }
}

const idOf = (odd: OddCharge) => `${odd.kind}:${odd.entry_id}`;

/** "today", "yesterday" or "on Wed, Dec 2", to sit inside a sentence. */
function when(iso: string): string {
  const day = formatDay(iso);
  return day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`;
}

export function OddCharges({ userId, entries }: { userId: string; entries: LocalEntry[] }) {
  const { data } = useBankData<{ charges: OddCharge[] }>('odd', userId, fetchOddCharges);
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));
  const live = useMemo(() => new Set(entries.filter((e) => !e.deleted).map((e) => e.id)), [entries]);

  const shown = (data?.charges ?? []).filter(
    (odd) =>
      !dismissed.includes(idOf(odd)) &&
      live.has(odd.entry_id) &&
      (odd.kind !== 'twice' || (odd.other_entry_id !== undefined && live.has(odd.other_entry_id))),
  );
  if (shown.length === 0) return null;

  const dismiss = (odd: OddCharge) => {
    // Kept short: the list only goes back two weeks anyway.
    const next = [idOf(odd), ...dismissed].slice(0, 100);
    setDismissed(next);
    try {
      localStorage.setItem(dismissedKey(userId), JSON.stringify(next));
    } catch {
      /* it'll show again next time */
    }
  };

  return (
    <section className="panel odd" aria-label="Charges worth a look">
      <div className="panel-head">
        <h2 className="section-title">Worth a look</h2>
        <span className="small muted">from your bank</span>
      </div>
      <ul className="odd-list">
        {shown.map((odd) => (
          <li key={idOf(odd)} className="odd-item">
            <span className="odd-icon" aria-hidden="true">
              {odd.kind === 'twice' ? '×2' : '↑'}
            </span>
            <span className="bank-text">
              <strong>
                {odd.kind === 'twice' ? `Charged twice at ${odd.merchant}?` : `Bigger than usual at ${odd.merchant}`}
              </strong>
              <small>
                {odd.kind === 'twice'
                  ? `${formatMoney(odd.amount_cents)} twice ${when(odd.occurred_on)}. If you only paid once, ask your bank.`
                  : `${formatMoney(odd.amount_cents)} ${when(odd.occurred_on)}; usually about ${formatMoney(odd.typical_cents ?? 0)}.`}
              </small>
              {odd.bank && (
                <small className="entry-bank">
                  <MiniCard label={odd.bank} />
                  {odd.bank}
                </small>
              )}
            </span>
            <button type="button" className="ghost small-button" onClick={() => dismiss(odd)}>
              Looks fine
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
