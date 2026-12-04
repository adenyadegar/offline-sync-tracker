import { useMemo } from 'react';

import type { Account } from '../lib/bank';
import { formatMoney, formatMoneyWhole, timeAgo, todayISO } from '../lib/format';
import { pace, shiftMonth } from '../lib/tracking';
import type { LocalEntry } from '../lib/types';
import { availableCents, entriesForAccount, kindLabel, utilisation } from '../lib/wallet';
import { CategoryAvatar } from './CategoryAvatar';
import { EntryList } from './EntryList';
import { RefreshButton } from './RefreshButton';
import { WalletCard } from './WalletCard';

/**
 * One card or account up close: its balance and limit from the bank, and
 * what went on it from the ledger - so the spending part works offline.
 */

// Lenders look at how much of a card's limit is in use; under this is the usual advice.
const GOOD_UTILISATION = 0.3;

function monthShort(month: string): string {
  const [y = 1970, m = 1] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' });
}

function monthLong(month: string): string {
  const [y = 1970, m = 1] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long' });
}

/** Spending on this card for the last six months: one series, so no legend. */
function MonthBars({ months }: { months: { month: string; total: number }[] }) {
  const width = 320;
  const height = 120;
  const pad = { top: 18, bottom: 22, left: 4, right: 4 };
  const max = Math.max(1, ...months.map((m) => m.total));
  const band = (width - pad.left - pad.right) / months.length;
  const bar = Math.min(24, band - 14);
  const plot = height - pad.top - pad.bottom;
  const base = pad.top + plot;

  return (
    <svg
      className="month-bars"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={months.map((m) => `${monthLong(m.month)}: ${formatMoneyWhole(m.total)}`).join('; ')}
    >
      <line className="chart-base" x1={pad.left} x2={width - pad.right} y1={base} y2={base} />
      {months.map((m, i) => {
        const center = pad.left + band * i + band / 2;
        const h = m.total > 0 ? Math.max((m.total / max) * plot, 2) : 0;
        const x = center - bar / 2;
        const r = Math.min(4, h, bar / 2);
        // Rounded at the data end, square on the baseline.
        const d = `M${x},${base} V${base - h + r} Q${x},${base - h} ${x + r},${base - h} H${x + bar - r} Q${x + bar},${base - h} ${x + bar},${base - h + r} V${base} Z`;
        const last = i === months.length - 1;
        return (
          <g key={m.month} className={last ? 'is-current' : ''}>
            {h > 0 && <path className="bar" d={d} />}
            {last && m.total > 0 && (
              <text className="bar-value" x={center} y={base - h - 6} textAnchor="middle">
                {formatMoneyWhole(m.total)}
              </text>
            )}
            {/* The whole month is the hover target, not just the bar. */}
            <rect className="chart-hit" x={pad.left + band * i} y={pad.top - 12} width={band} height={plot + 12}>
              <title>
                {monthLong(m.month)}: {formatMoney(m.total)}
              </title>
            </rect>
            <text className="chart-label" x={center} y={height - 6} textAnchor="middle">
              {monthShort(m.month)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CardDetail({
  account,
  entries,
  onBack,
}: {
  account: Account;
  entries: LocalEntry[];
  onBack: () => void;
}) {
  const today = todayISO();
  const month = today.slice(0, 7);
  const mine = useMemo(() => entriesForAccount(entries, account), [entries, account]);
  const now = useMemo(() => pace(mine, month, today), [mine, month, today]);

  const months = useMemo(() => {
    const list = Array.from({ length: 6 }, (_, i) => ({ month: shiftMonth(month, i - 5), total: 0 }));
    const byMonth = new Map(list.map((m) => [m.month, m]));
    for (const entry of mine) {
      const bucket = byMonth.get(entry.fields.occurred_on.slice(0, 7));
      if (bucket) bucket.total += entry.fields.amount_cents;
    }
    return list;
  }, [mine, month]);

  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const entry of mine) {
      if (!entry.fields.occurred_on.startsWith(month)) continue;
      totals.set(entry.fields.category, (totals.get(entry.fields.category) ?? 0) + entry.fields.amount_cents);
    }
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [mine, month]);

  const used = utilisation(account);
  const available = availableCents(account);
  const diff = now.spent - now.lastMonthSoFar;
  const previous = monthLong(shiftMonth(month, -1));
  const hasHistory = months.some((m) => m.total > 0);

  return (
    <div className="view card-detail">
      <div className="detail-nav">
        <button type="button" className="back" onClick={onBack}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Wallet
        </button>
        <RefreshButton />
      </div>

      <WalletCard account={account} />

      {(account.status === 'login_required' || account.status === 'error') && (
        <p className="notice warn">
          {account.institution} has stopped sending updates, so this balance may be out of date. Sign
          back in under Connected banks on the Wallet tab.
        </p>
      )}

      <section className="stat-grid" aria-label="Balances">
        <div className="stat">
          <span className="stat-label">{account.owed ? 'Owed' : kindLabel(account) === 'Investing' ? 'Value' : 'Balance'}</span>
          <span className="stat-value">{formatMoney(Math.abs(account.current_cents))}</span>
        </div>
        {available !== null && (
          <div className="stat">
            <span className="stat-label">{account.owed ? 'Available credit' : 'Available'}</span>
            <span className="stat-value">{formatMoney(available)}</span>
          </div>
        )}
        {account.limit_cents !== null && account.owed && (
          <div className="stat">
            <span className="stat-label">Limit</span>
            <span className="stat-value">{formatMoneyWhole(account.limit_cents)}</span>
          </div>
        )}
        {used !== null && (
          <div className="stat stat-wide">
            <span className="stat-label">
              Using {Math.round(used * 100)}% of the limit
            </span>
            <span className="util-track" aria-hidden="true">
              <span className={`util-fill ${used > GOOD_UTILISATION ? 'is-high' : ''}`}
                style={{ width: `${Math.min(used, 1) * 100}%` }} />
              <span className="util-guide" style={{ left: `${GOOD_UTILISATION * 100}%` }} />
            </span>
            <span className="stat-note">
              {used > GOOD_UTILISATION
                ? `⚠ Over ${GOOD_UTILISATION * 100}%. Paying it down to ${formatMoneyWhole(Math.round(account.limit_cents! * GOOD_UTILISATION))} or less tends to help a credit score.`
                : `Under ${GOOD_UTILISATION * 100}%, where lenders like to see it.`}
            </span>
          </div>
        )}
      </section>

      <section className="panel" aria-label="Spending on this account">
        <div className="panel-head">
          <h2 className="section-title">Spent this month</h2>
          <span className="panel-figure">{formatMoney(now.spent)}</span>
        </div>
        {now.spent > 0 || now.lastMonthSoFar > 0 ? (
          <p className="muted small tight">
            {now.spent > 0 && `${mine.filter((e) => e.fields.occurred_on.startsWith(month)).length} charges · `}
            {diff === 0
              ? `the same as this point in ${previous}`
              : `${formatMoney(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than this point in ${previous}`}
          </p>
        ) : null}
        {hasHistory ? (
          <MonthBars months={months} />
        ) : (
          <p className="muted small tight">
            Nothing in your ledger is from this {account.owed ? 'card' : 'account'} yet. Charges show up
            here as the bank sends them.
          </p>
        )}
        {categories.length > 0 && (
          <ul className="mini-cats">
            {categories.map(([name, total]) => (
              <li key={name}>
                <CategoryAvatar category={name} size={28} />
                <span>{name}</span>
                <strong>{formatMoney(total)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      {mine.length > 0 && (
        <section aria-label="Recent activity">
          <h3 className="group-head">
            <span>Activity</span>
            {mine.length > 40 && <span className="small muted">latest 40</span>}
          </h3>
          <EntryList entries={mine.slice(0, 40)} empty={<p className="muted">No charges yet.</p>} />
        </section>
      )}

      {account.as_of && (
        <p className="muted small footnote">
          Balance from {account.institution}, updated {timeAgo(account.as_of)}. Spending is what's in your
          ledger with this card on it, including expenses you typed in that the bank matched.
        </p>
      )}
    </div>
  );
}
