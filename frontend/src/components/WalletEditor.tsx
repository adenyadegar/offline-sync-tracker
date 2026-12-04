import { useState } from 'react';

import type { Account, WalletLayout } from '../lib/bank';
import { accountKey, accountLabel } from '../lib/wallet';
import { MiniCard } from './EntryList';

/**
 * Arranging the wallet: move cards up and down, hide the ones not worth
 * seeing (an old savings account, a loan). Saved to the account, so every
 * device shows the same wallet. Hidden cards still count toward net worth.
 */

function Arrow({ up }: { up: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  );
}

/** An open eye while the card shows in the wallet; struck through once it's hidden. */
function Eye({ open }: { open: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
  );
}

export function WalletEditor({
  accounts,
  hidden,
  onSave,
  onCancel,
}: {
  /** Every account, in the wallet's current order. */
  accounts: Account[];
  hidden: Set<string>;
  onSave: (layout: WalletLayout) => Promise<void>;
  onCancel: () => void;
}) {
  const [items, setItems] = useState(() =>
    accounts.map((account) => ({ account, hidden: hidden.has(accountKey(account)) })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const move = (index: number, by: number) => {
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave({
        order: items.map((i) => accountKey(i.account)),
        hidden: items.filter((i) => i.hidden).map((i) => accountKey(i.account)),
      });
    } catch {
      setError('Couldn’t save that. Try again with a connection.');
      setBusy(false);
    }
  };

  return (
    <section className="panel wallet-editor" aria-label="Arrange your wallet">
      <div className="panel-head">
        <h2 className="section-title">Arrange your wallet</h2>
      </div>
      <ul className="card-list">
        {items.map((item, index) => {
          const { account } = item;
          const name = `${account.institution} ${account.name}`;
          return (
            <li key={accountKey(account)} className={`account-row ${item.hidden ? 'is-hidden' : ''}`}>
              <MiniCard label={accountLabel(account)} />
              <span className="bank-text">
                <strong>{account.name}</strong>
                <small>
                  {account.institution}
                  {account.mask && ` ••${account.mask}`}
                  {item.hidden && ' · hidden'}
                </small>
              </span>
              <span className="editor-actions">
                <button type="button" className="icon-button" disabled={busy || index === 0}
                  onClick={() => move(index, -1)} aria-label={`Move ${name} up`}>
                  <Arrow up />
                </button>
                <button type="button" className="icon-button" disabled={busy || index === items.length - 1}
                  onClick={() => move(index, 1)} aria-label={`Move ${name} down`}>
                  <Arrow up={false} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-pressed={item.hidden}
                  aria-label={`Hide ${name}`}
                  title={item.hidden ? 'Show in the wallet' : 'Hide from the wallet'}
                  onClick={() =>
                    setItems((list) => list.map((it, i) => (i === index ? { ...it, hidden: !it.hidden } : it)))
                  }
                >
                  <Eye open={!item.hidden} />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="muted small tight-top">Hidden cards still count toward your net worth.</p>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Done'}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
