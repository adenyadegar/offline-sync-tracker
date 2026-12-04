import { useEffect, useMemo, useState } from 'react';

import { useBankCheck } from '../hooks/useBankSync';
import { useBankData } from '../hooks/useBankData';
import { useNow } from '../hooks/useNow';
import {
  announceBankChange,
  fetchBalances,
  saveWalletLayout,
  type Account,
  type Balances,
  type WalletLayout,
} from '../lib/bank';
import { formatMoney, formatMoneyWhole, timeAgo } from '../lib/format';
import type { LocalEntry } from '../lib/types';
import { accountKey, arrange } from '../lib/wallet';
import { Banks } from './Banks';
import { CardDetail } from './CardDetail';
import { CreditScoreCard } from './CreditScoreCard';
import { Leftovers } from './Leftovers';
import { NotificationSettings } from './NotificationSettings';
import { RefreshButton } from './RefreshButton';
import { TransferRules } from './TransferRules';
import { WalletCard } from './WalletCard';
import { WalletEditor } from './WalletEditor';

/**
 * Every connected account as a card, with what you have against what you owe
 * on top. Balances are as of each bank's last sync; tap a card for its own
 * page - limit, what's left, and what went on it, from the ledger.
 */

function oldest(accounts: Account[]): string | null {
  const times = accounts.map((a) => a.as_of).filter((t): t is string => Boolean(t));
  return times.length ? times.sort()[0]! : null;
}

function HaveOweBar({ have, owe }: { have: number; owe: number }) {
  const whole = Math.max(have, 0) + Math.max(owe, 0);
  if (whole <= 0) return null;
  const haveShare = Math.max(have, 0) / whole;
  const label =
    `You have ${formatMoney(have)} and owe ${formatMoney(owe)}: ` +
    `${Math.round(haveShare * 100)}% of the total is yours.`;
  return (
    <div className="split" role="img" aria-label={label}>
      <div className="split-bar">
        {have > 0 && (
          <span className="split-part split-have" style={{ flexGrow: haveShare }} title={`Have ${formatMoney(have)}`} />
        )}
        {owe > 0 && (
          <span className="split-part split-owe" style={{ flexGrow: 1 - haveShare }} title={`Owe ${formatMoney(owe)}`} />
        )}
      </div>
    </div>
  );
}

export function WalletView({ userId, entries }: { userId: string; entries: LocalEntry[] }) {
  const { data, loading } = useBankData<Balances>('balances', userId, fetchBalances);
  const check = useBankCheck();
  useNow(30_000);
  // Just saved, until the server's copy comes back with it: no flicker back to the old order.
  const [savedLayout, setSavedLayout] = useState<WalletLayout | null>(null);
  useEffect(() => setSavedLayout(null), [data]);
  const layout = savedLayout ?? data?.layout ?? null;
  const { shown, hidden } = useMemo(() => arrange(data?.accounts ?? [], layout), [data, layout]);
  const accounts = useMemo(() => [...shown, ...hidden], [shown, hidden]);
  const [editing, setEditing] = useState(false);
  const [main, ...others] = data?.totals ?? [];
  const updated = oldest(accounts);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = accounts.find((a) => accountKey(a) === openKey) ?? null;

  // A card's page is a step into the wallet: the phone's back gesture leaves it.
  useEffect(() => {
    const onPop = () => setOpenKey(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openCard = (account: Account) => {
    window.history.pushState({ card: accountKey(account) }, '');
    setOpenKey(accountKey(account));
    window.scrollTo({ top: 0 });
  };
  const closeCard = () => {
    if ((window.history.state as { card?: string } | null)?.card) window.history.back();
    else setOpenKey(null);
  };

  if (open) return <CardDetail account={open} entries={entries} onBack={closeCard} />;

  return (
    <div className="view">
      {main ? (
        <section className="hero hero-wallet" aria-label="Net worth">
          <div className="hero-row">
            <p className="hero-label">Net worth</p>
            <RefreshButton />
          </div>
          <p className={`hero-number ${main.net_cents < 0 ? 'is-negative' : ''}`}>
            {formatMoneyWhole(main.net_cents)}
            {data!.totals.length > 1 && <small> {main.currency}</small>}
          </p>
          <div className="stat-pair">
            <div className="stat">
              <span className="stat-label">
                <i className="swatch split-have" aria-hidden="true" /> You have
              </span>
              <span className="stat-value">{formatMoney(main.have_cents)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">
                <i className="swatch split-owe" aria-hidden="true" /> You owe
              </span>
              <span className="stat-value">{formatMoney(main.owe_cents)}</span>
            </div>
          </div>
          <HaveOweBar have={main.have_cents} owe={main.owe_cents} />
          {others.map((t) => (
            <p key={t.currency} className="muted small">
              Also {formatMoney(t.have_cents)} held and {formatMoney(t.owe_cents)} owed in {t.currency}.
            </p>
          ))}
          <p className="hero-foot">
            {check.checking
              ? 'Checking your banks…'
              : updated
                ? `Updated ${timeAgo(updated)} · pull down to refresh`
                : 'Pull down to refresh'}
          </p>
        </section>
      ) : (
        !loading && (
          <section className="hero hero-empty" aria-label="Wallet">
            <p className="hero-label">Your wallet</p>
            <p className="muted">
              Connect a bank below and your cards and accounts show up here, with what's in them
              against what's on your cards and loans.
            </p>
          </section>
        )
      )}

      {editing ? (
        <WalletEditor
          accounts={accounts}
          hidden={new Set(hidden.map(accountKey))}
          onCancel={() => setEditing(false)}
          onSave={async (next) => {
            setSavedLayout(await saveWalletLayout(next));
            setEditing(false);
            announceBankChange();
          }}
        />
      ) : accounts.length > 0 ? (
        <section className="group" aria-label="Cards and accounts">
          <h3 className="group-head">
            <span>Cards &amp; accounts</span>
            <button type="button" className="link group-action" onClick={() => setEditing(true)}>
              Edit
            </button>
          </h3>
          {shown.length > 0 ? (
            <ul className="wallet-stack">
              {shown.map((account) => (
                <li key={accountKey(account)}>
                  <WalletCard account={account} as="button" onOpen={() => openCard(account)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty muted">Every card is hidden. Tap Edit to show some.</p>
          )}
          {hidden.length > 0 && shown.length > 0 && (
            <p className="muted small footnote">
              {hidden.length} hidden ({hidden.map((a) => a.name).join(', ')}), still counted in net worth.
            </p>
          )}
        </section>
      ) : (
        !loading && (
          <div className="wcard wcard-placeholder" aria-hidden="true">
            <span className="wcard-top">
              <span className="wcard-id">
                <span className="wcard-bank">No cards yet</span>
                <span className="wcard-name">Connected accounts appear here</span>
              </span>
            </span>
          </div>
        )
      )}

      <NotificationSettings />

      <Leftovers userId={userId} />

      <CreditScoreCard userId={userId} />

      <TransferRules />

      <Banks />
    </div>
  );
}
