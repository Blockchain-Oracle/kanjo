/**
 * A recovery-key export waiting on Google sign-in. Google returns the person to You with Privy's
 * reply in the URL; You sees this mark and opens the export again, so the sign-in completes and the
 * key shows. Kept apart from privy.tsx so You can check it without loading Privy.
 */
export const EXPORT_MARK = 'kanjo.export'

export const pendingExport = () =>
  sessionStorage.getItem(EXPORT_MARK) != null && new URLSearchParams(location.search).has('privy_oauth_state')
