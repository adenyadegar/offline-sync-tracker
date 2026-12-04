import { useState } from 'react';

import { useBankData } from '../hooks/useBankData';
import {
  announceBankChange,
  fetchSubscriptions,
  hideSubscription,
  removeSubscription,
  type RecurringStream,
  type Subscriptions,
  unhideSubscription,
} from '../lib/bank';
import { formatMoney, formatMoneyWhole, todayISO } from '../lib/format';
import { AddSubscription } from './AddSubscription';
import { NotificationSettings } from './NotificationSettings';
import { offerUndo } from './UndoBar';

/**
 * Repeating charges, by when they next renew. The list comes from the server:
 * Plaid's recurring detection when the account has it, otherwise the ledger's
 * own history (the same merchant at a steady price and gap).
 *
 * Any of them can be removed. One added by hand is deleted; a found one is
 * taken off the list (a bank fee or rent isn't a subscription), which the
 * server remembers so it stays off, and can be put back.
 */

const FREQUENCY: Record<string, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  semi_monthly: 'Twice a month',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  annually: 'Yearly',
};

function daysUntil(iso: string): number {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number);
  const [ty = 1970, tm = 1, td = 1] = todayISO().split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

function when(days: number): string {
  if (days < 0) return 'due';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

function shortDate(iso: string): string {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function bucketOf(days: number | null): string {
  if (days === null) return 'Date unknown';
  if (days <= 7) return 'Next 7 days';
  if (days <= 31) return 'This month';
  return 'Later';
}

const BUCKETS = ['Next 7 days', 'This month', 'Later', 'Date unknown'];

const OFFLINE = 'Could not reach the server. Try again with a connection.';

/** A name read loosely, as the server does: "HTS*4471" and "Hts" are the same. */
const looseKey = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/** The list with a found one off it (or back on), and its total to match. */
function withHidden(data: Subscriptions, name: string, hide: boolean, restore?: RecurringStream): Subscriptions {
  const key = looseKey(name);
  const isIt = (s: RecurringStream) => s.source !== 'manual' && looseKey(s.merchant) === key;
  let streams = data.streams.filter((s) => !(hide && isIt(s)));
  if (!hide && restore && !streams.includes(restore)) streams = [...streams, restore];
  const hidden = (data.hidden ?? []).filter((n) => looseKey(n) !== key);
  return {
    ...data,
    streams,
    monthly_total_cents: streams.reduce((sum, s) => sum + s.monthly_cents, 0),
    hidden: hide ? [...hidden, name].sort() : hidden,
  };
}

function SubscriptionRow({ stream, onHide }: { stream: RecurringStream; onHide: () => void }) {
  const days = stream.next_date ? daysUntil(stream.next_date) : null;
  const name = stream.merchant || stream.category;
  return (
    <li className="sub-row">
      <span className="avatar" aria-hidden="true">
        {name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="bank-text">
        <strong>{name}</strong>
        <small>
          {formatMoney(stream.amount_cents)} · {FREQUENCY[stream.frequency] ?? stream.frequency}
          {stream.frequency !== 'monthly' && ` · ≈${formatMoney(stream.monthly_cents)}/mo`}
          {stream.source === 'manual' && ' · added by you'}
        </small>
      </span>
      <span className="renews">
        {stream.next_date ? (
          <>
            <strong>{shortDate(stream.next_date)}</strong>
            <small className={days !== null && days <= 3 ? 'soon' : ''}>{when(days!)}</small>
          </>
        ) : (
          <small className="muted">last {shortDate(stream.last_date)}</small>
        )}
      </span>
      {(stream.id !== undefined || looseKey(stream.merchant) !== '') && (
        <button
          type="button"
          className="row-remove"
          aria-label={`Remove ${name}`}
          title="Remove"
          onClick={() => {
            if (stream.id === undefined) {
              onHide();
            } else if (window.confirm(`Remove ${name} from your subscriptions?`)) {
              void removeSubscription(stream.id).then(announceBankChange).catch(() => {
                window.alert(OFFLINE);
              });
            }
          }}
        >
          &times;
        </button>
      )}
    </li>
  );
}

export function SubscriptionsView({ userId }: { userId: string }) {
  const { data, loading, update } = useBankData<Subscriptions>('subscriptions', userId, fetchSubscriptions);
  const [adding, setAdding] = useState(false);

  // Both show at once and are undone if the server can't be reached. Putting
  // one back from the note asks the server for it, since its details are gone.
  const putBack = (name: string, stream?: RecurringStream) => {
    update((current) => withHidden(current, name, false, stream));
    unhideSubscription(name).then(
      () => {
        if (!stream) announceBankChange();
      },
      () => {
        update((current) => withHidden(current, name, true));
        window.alert(OFFLINE);
      },
    );
  };

  const hide = (stream: RecurringStream) => {
    const name = stream.merchant;
    update((current) => withHidden(current, name, true));
    hideSubscription(name).then(
      () => offerUndo(`Removed ${name}`, () => putBack(name, stream)),
      () => {
        update((current) => withHidden(current, name, false, stream));
        window.alert(OFFLINE);
      },
    );
  };
  const streams = [...(data?.streams ?? [])].sort((a, b) =>
    (a.next_date ?? '9999') < (b.next_date ?? '9999') ? -1 : 1,
  );

  const groups = BUCKETS.map((bucket) => ({
    bucket,
    members: streams.filter(
      (s) => bucketOf(s.next_date ? daysUntil(s.next_date) : null) === bucket,
    ),
  })).filter((g) => g.members.length > 0);

  return (
    <div className="view">
      <section className="hero" aria-label="Subscriptions total">
        <p className="hero-label">Subscriptions</p>
        <p className="hero-number">
          {formatMoney(data?.monthly_total_cents ?? 0)}
          <small> / month</small>
        </p>
        {data && data.streams.length > 0 && (
          <p className="hero-sub">
            {data.streams.length} repeating {data.streams.length === 1 ? 'charge' : 'charges'} ·{' '}
            {formatMoneyWhole((data.monthly_total_cents ?? 0) * 12)} a year
          </p>
        )}
        {!adding && (
          <button type="button" className="hero-action" onClick={() => setAdding(true)}>
            + Add a subscription
          </button>
        )}
      </section>

      {adding && <AddSubscription onClose={() => setAdding(false)} />}

      <NotificationSettings />

      {groups.map((group) => (
        <section key={group.bucket} className="group" aria-label={group.bucket}>
          <h3 className="group-head">
            <span>{group.bucket}</span>
            <span className="group-total">
              {formatMoney(group.members.reduce((sum, s) => sum + s.amount_cents, 0))}
            </span>
          </h3>
          <ul className="card-list">
            {group.members.map((stream) => (
              <SubscriptionRow
                key={`${stream.merchant}-${stream.frequency}-${stream.source}`}
                stream={stream}
                onHide={() => hide(stream)}
              />
            ))}
          </ul>
        </section>
      ))}

      {!loading && streams.length === 0 && (
        <p className="empty muted">
          No repeating charges found yet. They show up once a merchant has charged a steady
          amount at a steady gap - for monthly ones, about three months of history.
        </p>
      )}

      {data && streams.length > 0 && (
        <p className="muted small footnote">
          {data.source === 'plaid'
            ? 'Found by Plaid in your bank history.'
            : 'Spotted in your ledger: the same merchant at a steady price and a steady gap.'}{' '}
          Ones you add yourself replace a found one with the same name.{' '}
          Renewal dates are predictions from past charges; monthly figures for weekly and yearly
          charges are averages.
        </p>
      )}

      {data?.hidden && data.hidden.length > 0 && (
        <p className="muted small footnote">
          Taken off the list, and left out of reminders:{' '}
          {data.hidden.map((name, i) => (
            <span key={name}>
              {i > 0 && ', '}
              {name}{' '}
              <button type="button" className="link" onClick={() => putBack(name)}>
                Put back
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
