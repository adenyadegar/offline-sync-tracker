import { useEffect, useState } from 'react';

import {
  fetchEveryCharge,
  pushState,
  type PushState,
  sendTest,
  setEveryCharge,
  turnOff,
  turnOn,
} from '../lib/push';

/**
 * Notifications on this device: renewal reminders and subscription charges,
 * and - if asked for - every new card charge as the bank reports it.
 */

const EXPLAIN: Record<PushState, string> = {
  unsupported: 'This browser can’t show notifications. Chrome, Edge, Firefox and Safari can.',
  'needs-install':
    'On iPhone, notifications only work from the Home Screen: tap Share, then “Add to Home Screen”, and open Tally from there.',
  'not-configured': 'Notifications aren’t set up on the server yet.',
  denied: 'Notifications are blocked for Tally. Allow them in your browser or phone settings, then come back.',
  off: 'Get a heads-up the day before a subscription renews, a note when it’s charged or a charge looks odd, and - if you like - every card charge.',
  on: 'On for this device: the day before a renewal, when a subscription is charged, and charges that look odd (bigger than usual, or twice).',
};

function Bell() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

function CardIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6 15h4" />
    </svg>
  );
}

export function NotificationSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [everyCharge, setEvery] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void pushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  useEffect(() => {
    if (state !== 'on') return;
    void fetchEveryCharge().then(setEvery).catch(() => setEvery(null));
  }, [state]);

  if (!state) return null;

  const run = async (action: () => Promise<unknown>, after?: (value: never) => void) => {
    setBusy(true);
    setNote(null);
    try {
      const value = await action();
      after?.(value as never);
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : 'That didn’t work. Try again with a connection.');
    } finally {
      setBusy(false);
    }
  };

  const test = () =>
    run(sendTest, () => setNote('Sent. It should arrive in a few seconds.'));

  return (
    <section className="panel notify" aria-label="Notifications">
      <div className="notify-row">
        <span className="notify-icon" aria-hidden="true">
          <Bell />
        </span>
        <span className="bank-text">
          <strong>Notifications</strong>
          <small>{EXPLAIN[state]}</small>
        </span>
        {(state === 'off' || state === 'on') && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={state === 'on'}
              disabled={busy}
              onChange={(event) =>
                void run(event.target.checked ? turnOn : turnOff, (next: PushState) => setState(next))
              }
              aria-label="Notifications on this device"
            />
            <span aria-hidden="true" />
          </label>
        )}
      </div>
      {state === 'on' && everyCharge !== null && (
        <div className="notify-row">
          <span className="notify-icon" aria-hidden="true">
            <CardIcon />
          </span>
          <span className="bank-text">
            <strong>Every card charge</strong>
            <small>
              {everyCharge
                ? 'You’ll hear about each new charge as soon as your bank reports it.'
                : 'Also tell me about each new charge from a connected card or account.'}
            </small>
          </span>
          <label className="toggle">
            <input
              type="checkbox"
              checked={everyCharge}
              disabled={busy}
              onChange={(event) => {
                const on = event.target.checked;
                void run(() => setEveryCharge(on), (value: boolean) => setEvery(value));
              }}
              aria-label="Every card charge"
            />
            <span aria-hidden="true" />
          </label>
        </div>
      )}
      {state === 'on' && (
        <button type="button" className="link" disabled={busy} onClick={() => void test()}>
          Send a test notification
        </button>
      )}
      {note && <p className="form-notice">{note}</p>}
    </section>
  );
}
