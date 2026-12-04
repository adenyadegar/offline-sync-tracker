import { useState } from 'react';

import { engine } from '../engine';
import { formatDay, formatMoney } from '../lib/format';
import type { LocalEntry } from '../lib/types';
import { cardTheme } from '../lib/wallet';
import { CategoryAvatar } from './CategoryAvatar';
import { EntryForm } from './EntryForm';
import { offerUndo } from './UndoBar';

/** The log itself, grouped by the day the money was spent. */

function StatusBadge({ entry }: { entry: LocalEntry }) {
  if (entry.hasConflict) {
    return (
      <span className="badge badge-conflict" title="Needs your decision">
        conflict
      </span>
    );
  }
  if (entry.isNew) {
    return (
      <span className="badge badge-pending" title="Saved here, not sent yet">
        not sent
      </span>
    );
  }
  if (entry.pendingOps > 0) {
    return (
      <span
        className="badge badge-pending"
        title={`Edited here: ${entry.pendingFields.join(', ')}`}
      >
        queued
      </span>
    );
  }
  // The usual case, so it stays quiet: a small tick rather than a label on every row.
  return (
    <span className="badge badge-synced" title={`Synced, revision ${entry.rev}`}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      <span className="sr-only">synced</span>
    </span>
  );
}

/** A tiny card in the account's colours, beside the account's name. */
export function MiniCard({ label }: { label: string }) {
  return <i className={`mini-card theme-${cardTheme(label)}`} aria-hidden="true" />;
}

function EntryRow({ entry }: { entry: LocalEntry }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="entry editing">
        <EntryForm entry={entry} onDone={() => setEditing(false)} />
      </li>
    );
  }

  const title = entry.fields.merchant || entry.fields.category;
  return (
    <li className={`entry ${entry.hasConflict ? 'has-conflict' : ''}`}>
      <button
        type="button"
        className="entry-main"
        onClick={() => setEditing(true)}
        aria-label={`Edit ${title}`}
      >
        <CategoryAvatar category={entry.fields.category} />
        <span className="entry-text">
          <strong>{title}</strong>
          <small>
            {entry.fields.category}
            {entry.fields.note ? ` · ${entry.fields.note}` : ''}
          </small>
          {entry.fields.bank && (
            <small className="entry-bank" title="Seen on your bank statement">
              <MiniCard label={entry.fields.bank} />
              {entry.fields.bank}
            </small>
          )}
        </span>
        <span className="entry-right">
          <span className="entry-amount">{formatMoney(entry.fields.amount_cents)}</span>
          <StatusBadge entry={entry} />
        </span>
      </button>
      <button
        type="button"
        className="entry-delete"
        onClick={() => {
          void engine.deleteEntry(entry.id);
          offerUndo(`Deleted ${title}`, () => engine.restoreEntry(entry.id));
        }}
        aria-label="Delete entry"
        title="Delete"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </li>
  );
}

export function EntryList({
  entries,
  empty,
}: {
  entries: LocalEntry[];
  /** What to say when there's nothing to list. */
  empty?: React.ReactNode;
}) {
  if (entries.length === 0) {
    return (
      <div className="empty">
        {empty ?? (
          <>
            <p>No expenses yet.</p>
            <p className="muted">
              Add one above. It saves on this device straight away, with or without a
              connection.
            </p>
          </>
        )}
      </div>
    );
  }

  const days = new Map<string, LocalEntry[]>();
  for (const entry of entries) {
    const bucket = days.get(entry.fields.occurred_on);
    if (bucket) bucket.push(entry);
    else days.set(entry.fields.occurred_on, [entry]);
  }

  return (
    <div className="entry-list">
      {[...days.entries()].map(([day, dayEntries]) => {
        const total = dayEntries.reduce((sum, entry) => sum + entry.fields.amount_cents, 0);
        return (
          <section key={day} className="day-group">
            <h3 className="day-header">
              <span>{formatDay(day)}</span>
              <span className="day-total">{formatMoney(total)}</span>
            </h3>
            <ul className="entries">
              {dayEntries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
