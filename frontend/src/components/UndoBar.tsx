import { useEffect, useSyncExternalStore } from 'react';

/**
 * "Deleted Coop · Undo", for a few seconds after something is deleted.
 *
 * The delete itself happens straight away - it's queued like any other
 * write, and may well reach the server before anyone reaches Undo - so undo
 * is a second write that brings it back (see compact.ts for the case where
 * the two never leave the device). Only the latest delete can be undone.
 */

const SHOW_FOR_MS = 6000;

interface Offer {
  key: number;
  message: string;
  undo: () => unknown;
}

let offer: Offer | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function set(next: Offer | null): void {
  offer = next;
  window.clearTimeout(timer);
  if (next) timer = window.setTimeout(() => set(null), SHOW_FOR_MS);
  for (const listener of listeners) listener();
}

export function offerUndo(message: string, undo: () => unknown): void {
  set({ key: Date.now(), message, undo });
}

export function UndoBar() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offer,
  );

  // Leaving the app (or this account) with an offer up shouldn't bring it back later.
  useEffect(() => () => set(null), []);

  return (
    <div className="undo-bar-slot" role="status" aria-live="polite">
      {current && (
        <div className="undo-bar" key={current.key}>
          <span>{current.message}</span>
          <button
            type="button"
            onClick={() => {
              const { undo } = current;
              set(null);
              void Promise.resolve(undo());
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
