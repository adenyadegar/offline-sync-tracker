import type { Account } from '../lib/bank';
import { formatMoney } from '../lib/format';
import { accountLabel, cardTheme, kindLabel, utilisation } from '../lib/wallet';

/**
 * One account as a card. The top strip carries what matters when cards are
 * stacked (whose it is, and the balance), since that's all a stacked card
 * shows. No card network logos: Plaid doesn't say which network a card is on.
 */

function Chip() {
  return (
    <svg className="wcard-chip" width="38" height="28" viewBox="0 0 38 28" aria-hidden="true">
      <rect x="0.5" y="0.5" width="37" height="27" rx="5" />
      <path d="M0.5 9.5h11M0.5 18.5h11M26.5 9.5h11M26.5 18.5h11M11.5 0.5v27M26.5 0.5v27M11.5 14h15" />
    </svg>
  );
}

function Contactless() {
  return (
    <svg className="wcard-wave" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17" />
    </svg>
  );
}

export function WalletCard({ account, as = 'div', onOpen }: {
  account: Account;
  as?: 'div' | 'button';
  onOpen?: () => void;
}) {
  const label = accountLabel(account);
  const used = utilisation(account);
  const owedNow = account.owed && account.current_cents > 0;
  const stale = account.status === 'login_required' || account.status === 'error';
  const balance = (
    <>
      {owedNow ? '−' : ''}
      {formatMoney(Math.abs(account.current_cents))}
    </>
  );

  const face = (
    <>
      <span className="wcard-top">
        <span className="wcard-id">
          <span className="wcard-bank">{account.institution}</span>
          <span className="wcard-name">{account.name}</span>
        </span>
        <span className="wcard-balance">
          <small>{account.owed ? 'Owed' : 'Balance'}</small>
          <strong>{balance}</strong>
        </span>
      </span>
      <span className="wcard-mid">
        {(account.type === 'credit' || account.type === 'depository') && (
          <>
            <Chip />
            <Contactless />
          </>
        )}
        {stale && <span className="wcard-warn">Needs sign-in</span>}
      </span>
      <span className="wcard-bottom">
        <span className="wcard-mask">{account.mask ? `•••• ${account.mask}` : ' '}</span>
        <span className="wcard-kind">{kindLabel(account)}</span>
      </span>
      {used !== null && (
        <span className="wcard-util" aria-hidden="true">
          <span style={{ width: `${Math.min(used, 1) * 100}%` }} />
        </span>
      )}
    </>
  );

  const className = `wcard theme-${cardTheme(label)}`;
  const description =
    `${account.institution} ${account.name}${account.mask ? ` ending ${account.mask}` : ''}, ` +
    `${account.owed ? 'owed' : 'balance'} ${formatMoney(Math.abs(account.current_cents))}`;

  if (as === 'button') {
    return (
      <button type="button" className={className} onClick={onOpen} aria-label={`${description}. Open`}>
        {face}
      </button>
    );
  }
  return (
    <div className={className} role="img" aria-label={description}>
      {face}
    </div>
  );
}
