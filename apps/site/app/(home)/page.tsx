import Image from 'next/image';
import Link from 'next/link';
import { Showcase } from '@/components/showcase';
import { appUrl, priceCredit } from '@/lib/shared';
export default function HomePage() {
  return (
    <>
      <section className="kj-hero kj-wrap">
        <div className="kj-copy">
          <span className="kj-label">
            <i /> Solana wallet
          </span>
          <h1>Kanjo</h1>
          <p>
            Request USDC, pay from the tokens you hold and follow your portfolio. Explore crypto and tokenized stocks from the same
            wallet.
          </p>
          <div className="kj-actions">
            <a className="kj-cta" href={appUrl}>
              Open Kanjo <span aria-hidden="true">↗</span>
            </a>
            <Link className="kj-secondary" href="/docs/install">
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="5.5" y="2" width="13" height="20" rx="3" />
                <path d="M11 18.5h2" />
              </svg>
              Install guide
            </Link>
          </div>
          <Link className="kj-practice" href="/demo">
            See a verified Devnet payment <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="kj-art">
          <div className="kj-halo" />
          <div className="kj-phone kj-back">
            <Image
              src="/screens/research-390.webp"
              alt="SKR daily chart and market details"
              width={390}
              height={844}
              loading="eager"
              unoptimized
            />
          </div>
          <div className="kj-phone kj-front">
            <Image
              src="/screens/receipt-390.webp"
              alt="A real Devnet shop payment that settled in USDC"
              width={390}
              height={844}
              loading="eager"
              unoptimized
            />
          </div>
        </div>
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
