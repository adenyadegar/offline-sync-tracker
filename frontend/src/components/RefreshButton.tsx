import { checkBanksNow, useBankCheck } from '../hooks/useBankSync';

/** Check the banks now; spins while a check (this one or an automatic one) is running. */
export function RefreshButton({ label = 'Check the banks now' }: { label?: string }) {
  const { checking } = useBankCheck();
  return (
    <button
      type="button"
      className={`icon-button ${checking ? 'is-spinning' : ''}`}
      onClick={() => void checkBanksNow()}
      disabled={checking}
      aria-label={checking ? 'Checking the banks' : label}
      title={label}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12a8 8 0 1 1-2.3-5.6" />
        <path d="M20 4v4h-4" />
      </svg>
    </button>
  );
}
