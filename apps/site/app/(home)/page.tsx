import { WalletGallery } from '@/components/wallet-gallery';
import Link from 'next/link';
import { Showcase } from '@/components/showcase';
import { appUrl, priceCredit } from '@/lib/shared';
export default function HomePage() {
  return (
    <>
      <section className="kj-hero">
        <div className="kj-copy kj-wrap">
          <h1>Kanjo</h1>
          <p>Request USDC, pay with your tokens and trade crypto and tokenized stocks on Solana.</p>
          <div className="kj-actions">
            <a className="kj-cta" href={appUrl}>
              Open Kanjo <span aria-hidden="true">↗</span>
            </a>
            <Link href="/demo" className="kj-secondary">
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <path fill="currentColor" d="M5 3.9a1 1 0 0 1 1.54-.84l9.3 6.1a1 1 0 0 1 0 1.68l-9.3 6.1A1 1 0 0 1 5 16.1z" />
              </svg>
              See checkout
            </Link>
          </div>
        </div>
        <WalletGallery />
      </section>
      <div className="kj-caption kj-wrap">
        <span>Captured in Kanjo · 12 Dec 2026</span>
        <a href={priceCredit}>Price data by CoinGecko</a>
      </div>
      <Showcase />
      <section className="kj-story kj-wrap">
        <div>
          <span className="kj-label">
            <i /> Devnet checkout
          </span>
          <h2>One bill, two wallets</h2>
          <p>
            A shop asked for one US cent. The buyer paid in SOL. See the two sides of the payment and check the final transfer on
            Solana.
          </p>
          <Link className="kj-link" href="/demo">
            Follow the payment <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="kj-slip">
          <span className="kj-label">Shop charge · Devnet</span>
          <strong>
            0.010002 <small>USDC</small>
          </strong>
          <dl>
            <div>
              <dt>Swap input</dt>
              <dd>0.000453098 SOL</dd>
            </div>
            <div>
              <dt>Network fee</dt>
              <dd>0.0000104 SOL</dd>
            </div>
            <div>
              <dt>Account setup</dt>
              <dd>0.00150895 SOL</dd>
            </div>
            <div>
              <dt>Total SOL spent</dt>
              <dd>0.001972448 SOL</dd>
            </div>
          </dl>
          <span>12 Dec 2026 · 12:44 UTC</span>
        </div>
      </section>
      <section className="kj-resources kj-wrap">
        <h2>Using Kanjo</h2>
        <div>
          <Link href="/docs/install">
            Get Kanjo on your device <span>↗</span>
          </Link>
          <Link href="/docs/payments/shop">
            Run a shop counter <span>↗</span>
          </Link>
          <Link href="/docs/markets/alerts">
            Set alerts and widgets <span>↗</span>
          </Link>
          <Link href="/docs/setup">
            Choose or recover a wallet <span>↗</span>
          </Link>
          <Link href="/docs/build">
            See how payments settle <span>↗</span>
          </Link>
        </div>
      </section>
    </>
  );
}
