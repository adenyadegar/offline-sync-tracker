import { useEffect, useRef, useState } from 'react';

/**
 * Pull down from the top of any tab to sync and check the banks. Installed,
 * the app has no browser pull-to-refresh of its own (and it would reload the
 * page rather than sync), so this is the gesture people reach for.
 *
 * Only the indicator moves; the page itself stays put, so nothing fights the
 * browser's scrolling.
 */

const THRESHOLD = 70;
const MAX_PULL = 110;

export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);
  const busyRef = useRef(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    const set = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };
    const onStart = (event: TouchEvent) => {
      // Only from the very top, with one finger, and not from inside a form field.
      const target = event.target as HTMLElement | null;
      if (busyRef.current || window.scrollY > 0 || event.touches.length !== 1) return;
      if (target?.closest('input, textarea, select, .no-pull')) return;
      start.current = event.touches[0]!.clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (start.current === null) return;
      const delta = event.touches[0]!.clientY - start.current;
      if (delta <= 0 || window.scrollY > 0) {
        if (pullRef.current) set(0);
        return;
      }
      // Resistance: the further it goes, the harder it pulls.
      set(Math.min(MAX_PULL, delta * 0.5));
    };
    const onEnd = () => {
      if (start.current === null) return;
      start.current = null;
      if (pullRef.current < THRESHOLD) {
        set(0);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      set(THRESHOLD * 0.75);
      void refreshRef.current().finally(() => {
        busyRef.current = false;
        setBusy(false);
        set(0);
      });
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const ready = pull >= THRESHOLD;
  const shown = busy || pull > 4;

  return (
    <div
      className={`ptr ${shown ? 'is-shown' : ''} ${busy ? 'is-busy' : ''}`}
      style={{ transform: `translate(-50%, ${pull - 44}px)` }}
      role="status"
      aria-live="polite"
    >
      <span className="ptr-icon" aria-hidden="true" style={{ transform: `rotate(${busy ? 0 : pull * 3}deg)` }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 12a8 8 0 1 1-2.3-5.6" />
          <path d="M20 4v4h-4" />
        </svg>
      </span>
      <span className="sr-only">{busy ? 'Refreshing' : ready ? 'Release to refresh' : ''}</span>
    </div>
  );
}
