import Link from 'next/link';
import { Brand } from '@/components/wordmark';
export default function NotFound() {
  return (
    <main className="kj-missing">
      <Brand />
      <h1>Page unavailable</h1>
      <p>
        Check the address or search the guide. If you were looking for a receipt, open Activity in Kanjo and choose the payment.
      </p>
      <nav>
        <Link href="/">Kanjo home</Link>
        <Link href="/docs">Search the guide</Link>
      </nav>
    </main>
  );
}
