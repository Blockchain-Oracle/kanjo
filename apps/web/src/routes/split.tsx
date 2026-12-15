import { createFileRoute, redirect } from '@tanstack/react-router'

/** Splitting starts on Get paid, where the amount is typed. */
export const Route = createFileRoute('/split')({
  beforeLoad: () => {
    throw redirect({ to: '/request', replace: true })
  },
})
