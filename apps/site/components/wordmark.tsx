/** Kanjo's mark (v3): one bill split into two halves, the two sides of every payment. */
export function Brand() {
  return (
    <span className="kj-brand">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor">
        <path d="M10.8 2a10 10 0 0 0 0 20z" />
        <path d="M13.2 2a10 10 0 0 1 0 20z" />
      </svg>
      Kanjo
    </span>
  );
}
