import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { checkoutProof, priceCredit } from '@/lib/shared';

export const metadata = {
  title: 'A one-cent shop checkout, recorded',
  description: 'One recorded payment from both sides: what the buyer spent in SOL and what the shop received in USDC.',
};

/** In lamports, from this payment's receipt. The two setups add up to the receipt's account setup. */
const spent = { swap: 453_098, shopAccount: 754_475, swapAccount: 754_475, fee: 10_400 };
const total = Object.values(spent).reduce((sum, lamports) => sum + lamports, 0);
/** Nine decimals on every row, so the digits line up and can be added. */
const sol = (lamports: number) => (lamports / 1e9).toFixed(9) + ' SOL';

function Receipt({ whose, price, children }: { whose: string; price: string; children: ReactNode }) {
  return (
    <article className="kj-receipt">
      <header>
        <h2>{whose} copy</h2>
        <span className="kj-tag kj-paid">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="m3 8.5 3.2 3.2L13 4.9" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Paid
        </span>
      </header>
      <strong>$0.01</strong>
      <small>{price}</small>
      <dl>{children}</dl>
      <footer>
        <span>Transaction 4Y39…8h18</span>
        <span>Finalized 12:44 UTC</span>
      </footer>
    </article>
  );
}

function Row({ label, note, logo, children }: { label: string; note?: ReactNode; logo?: string; children: ReactNode }) {
  return (
    <div>
      <dt>
        {/* eslint-disable-next-line @next/next/no-img-element -- a 28 px logo, already its final size */}
        {logo ? <img src={'/landing/assets/' + logo} alt="" width={28} height={28} /> : null}
        <span>
          {label}
          {note ? <small>{note}</small> : null}
        </span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function Demo() {
  return (
    <section className="kj-demo kj-wrap">
      <div className="kj-demo-head">
        <div className="kj-demo-tags">
          <span className="kj-label">Recorded checkout · 12 Dec 2026</span>
          <span className="kj-tag kj-test">Test money</span>
        </div>
        <h1>
          <span>A shop charged one cent.</span> <span>The buyer paid in SOL.</span>
        </h1>
        <p>One payment, and each side kept a receipt.</p>
      </div>
      <div className="kj-receipts">
        <Receipt whose="Shop’s" price="Asked for">
          <Row
            label="Received"
            note={
              <>
                <a href={priceCredit}>CoinGecko</a>: 1&nbsp;USDC&nbsp;=&nbsp;$0.99987
              </>
            }
            logo="usdc.png"
          >
            0.010002 USDC
          </Row>
        </Receipt>
        <Receipt whose="Buyer’s" price="The shop’s price">
          <Row label="Paid with" note="Test rate, not the market price" logo="sol-disc.svg">
            {sol(spent.swap)}
          </Row>
          <Row label="Shop account setup" note="First time only">
            {sol(spent.shopAccount)}
          </Row>
          <Row label="Swap account setup" note="First time only">
            {sol(spent.swapAccount)}
          </Row>
          <Row label="Network fee">{sol(spent.fee)}</Row>
          <Row label="Total spent">{sol(total)}</Row>
        </Receipt>
      </div>
      <div className="kj-demo-steps">
        <ol>
          <li>The shop asked for $0.01.</li>
          <li>The buyer approved on Android.</li>
          <li>Kanjo confirmed the shop got it.</li>
        </ol>
        <div className="kj-actions">
          <a className="kj-cta" href={checkoutProof}>
            View on Solana <Icon name="external" size={16} />
          </a>
          <Link className="kj-secondary" href="/docs/payments">
            Payment guide
          </Link>
        </div>
        <p className="kj-requirement">
          Paid on Devnet. To repeat it, follow the <Link href="/docs/build/local">local setup guide</Link>.
        </p>
      </div>
    </section>
  );
}
