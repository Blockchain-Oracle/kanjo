import { Redirect } from 'expo-router'

/** Splitting starts on Get paid, where the amount is typed. */
export default function Split() {
  return <Redirect href="/get-paid?side=friend" />
}
