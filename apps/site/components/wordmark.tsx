export function Brand() {
  return (
    <span className="kj-brand">
      <svg viewBox="0 0 40 18" width="37" height="18" aria-hidden="true">
        <defs>
          <linearGradient id="kj-tail">
            <stop stopColor="#ff6a12" stopOpacity="0" />
            <stop offset="1" stopColor="#ff6a12" />
          </linearGradient>
        </defs>
        <path d="M0 9 32 5.5v7L0 9Z" fill="url(#kj-tail)" />
        <circle cx="32" cy="9" r="7" fill="#ff6a12" />
      </svg>
      Kanjo
    </span>
  );
}
