import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';

import { ConflictList } from './components/ConflictList';
import { DevPanel } from './components/DevPanel';
import { EntryForm } from './components/EntryForm';
import { EntryList } from './components/EntryList';
import { InstallBanner, UpdateToast } from './components/InstallBanner';
import { OddCharges } from './components/OddCharges';
import { PullToRefresh } from './components/PullToRefresh';
import { SignIn } from './components/SignIn';
import { SpendingView } from './components/SpendingView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { SyncBar } from './components/SyncBar';
import { TabBar, type Tab, initialTab, rememberTab } from './components/TabBar';
import { UndoBar } from './components/UndoBar';
import { WalletView } from './components/WalletView';
import { bootstrap, engine, forgetThisDevice } from './engine';
import { checkBanksNow, useBankSync } from './hooks/useBankSync';
import { useEngineSnapshot } from './hooks/useEngineSnapshot';
import { authConfigured, currentSession, onSessionChange, supabase } from './lib/auth';
import { forgetBankCache } from './lib/bank';
import { formatMoney, todayISO } from './lib/format';
import { monthTotal } from './lib/materialize';
import { searchEntries } from './lib/tracking';
import type { LocalEntry } from './lib/types';

type AuthState = { status: 'loading' } | { status: 'signed-out' } | { status: 'signed-in'; session: Session };

function Boot({ message }: { message: string }) {
  return (
    <div className="boot">
      <img src="/icons/logo.svg" alt="" width="48" height="48" />
      <p>{message}</p>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    const apply = (session: Session | null) =>
      setAuth(session ? { status: 'signed-in', session } : { status: 'signed-out' });
    void currentSession().then(apply);
    return onSessionChange(apply);
  }, []);

  if (!authConfigured) {
    return <Boot message="This build has no Supabase project set (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY)." />;
  }
  if (auth.status === 'loading') return <Boot message="Opening your ledger..." />;
  if (auth.status === 'signed-out') return <SignIn />;

  const { user } = auth.session;
  // Keyed by account, so switching accounts can never show the last one's data.
  return <Ledger key={user.id} userId={user.id} email={user.email ?? ''} />;
}

function Ledger({ userId, email }: { userId: string; email: string }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void bootstrap(userId).finally(() => setReady(true));
  }, [userId]);

  if (!ready) return <Boot message="Opening your ledger..." />;
  return <LedgerView userId={userId} email={email} />;
}

/** The ledger, newest first, with a search over merchant, category, note, card and amount. */
function ExpenseLog({ entries }: { entries: LocalEntry[] }) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchEntries(entries, query), [entries, query]);
  const searching = query.trim() !== '';
  const total = results.reduce((sum, entry) => sum + entry.fields.amount_cents, 0);

  return (
    <section aria-label="Expenses" className="log">
      {entries.length > 0 && (
        <label className="search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            placeholder="Search expenses"
            aria-label="Search expenses"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      {searching && (
        <p className="search-summary" role="status">
          {results.length} {results.length === 1 ? 'expense' : 'expenses'}
          {results.length > 0 && <> · {formatMoney(total)}</>}
        </p>
      )}
      <EntryList
        entries={results}
        empty={searching ? <p className="muted">Nothing matches “{query.trim()}”.</p> : undefined}
      />
    </section>
  );
}

function LedgerView({ userId, email }: { userId: string; email: string }) {
  const snapshot = useEngineSnapshot();
  const [tab, setTab] = useState<Tab>(initialTab);
  useBankSync(userId);

  const choose = (next: Tab) => {
    setTab(next);
    rememberTab(next);
    window.scrollTo({ top: 0 });
  };

  const signOut = async () => {
    const { pending } = engine.getSnapshot().sync;
    if (
      pending > 0 &&
      !window.confirm(
        `${pending} ${pending === 1 ? 'change has' : 'changes have'} not synced yet, and signing out ` +
          'deletes this device’s copy. Sign out anyway?',
      )
    ) {
      return;
    }
    await forgetThisDevice();
    forgetBankCache(userId);
    // 'local' works with no signal: it ends the session on this device only.
    await supabase?.auth.signOut({ scope: 'local' });
    window.location.reload();
  };

  const month = todayISO().slice(0, 7);
  const total = monthTotal(snapshot.entries, month);

  return (
    <div className="app">
      <div className="top-chrome">
        <header className="app-bar">
          <img src="/icons/logo.svg" alt="" width="30" height="30" />
          <h1>Tally</h1>
          <span className="month-total" title="Spent this month">
            {formatMoney(total)}
            <small>this month</small>
          </span>
        </header>

        <SyncBar />
      </div>
      <PullToRefresh onRefresh={() => Promise.all([engine.sync(), checkBanksNow()])} />
      <UpdateToast />

      <main>
        <InstallBanner />

        {tab === 'expenses' && (
          <>
            <section className="composer" aria-label="Add an expense">
              <EntryForm />
            </section>

            <ConflictList conflicts={snapshot.conflicts} />

            <OddCharges userId={userId} entries={snapshot.entries} />

            <ExpenseLog entries={snapshot.visible} />

            <DevPanel entries={snapshot.entries} />
          </>
        )}
        {tab === 'spending' && <SpendingView entries={snapshot.entries} userId={userId} />}
        {tab === 'subscriptions' && <SubscriptionsView userId={userId} />}
        {tab === 'money' && <WalletView userId={userId} entries={snapshot.visible} />}
      </main>

      <footer className="app-footer">
        {tab === 'expenses' && (
          <p>
            Everything is stored on this device first. Syncing is something that happens
            afterwards, when there is a connection.
          </p>
        )}
        <p className="account">
          Signed in as {email}.{' '}
          <button type="button" className="link" onClick={signOut}>
            Sign out
          </button>
        </p>
      </footer>

      <UndoBar />
      <TabBar tab={tab} onChange={choose} conflicts={snapshot.conflicts.length} />
    </div>
  );
}
