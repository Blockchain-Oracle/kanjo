import Image from 'next/image';
import Link from 'next/link';
import { checkoutProof, priceCredit } from '@/lib/shared';
export const metadata = {
  title: 'A Devnet shop payment',
  description: 'See the SOL swap, fees and verified USDC receipt for a one-cent shop charge on Solana Devnet.',
};
export default function Demo() {
  return (
    <>
      <section className="kj-demo kj-wrap">
        <div>
          <span className="kj-label">
            <i /> Solana Devnet · 12 Dec 2026
          </span>
          <h1>A shop charged one cent. The buyer paid in SOL.</h1>
          <p>The receipt shows what each wallet exchanged. These were test funds.</p>
          <ol>
            <li>
              The shop entered <strong>USD 0.01</strong>. The CoinGecko rate at 12:39 UTC was 0.9998728274032971 USD per USDC.
              Rounding up to six decimals gave <strong>0.010002 USDC</strong>.
            </li>
            <li>
              The buyer approved a swap on Android. It spent <strong>0.000453098 SOL</strong>. The network fee was 0.0000104 SOL and
              two account deposits totalled 0.00150895 SOL.
            </li>
            <li>
              Kanjo checked the finalized transfer on Devnet. The shop received exactly <strong>0.010002 USDC</strong>. Both wallets
              could reopen the receipt in Activity.
            </li>
          </ol>
          <div className="kj-actions">
            <a className="kj-cta" href={checkoutProof}>
              Check on Solana <span aria-hidden="true">↗</span>
            </a>
            <Link className="kj-secondary" href="/docs/payments">
              Payment guide
            </Link>
          </div>
          <p className="kj-requirement">
            To repeat this checkout, use the <Link href="/docs/build/local">local API and clients</Link>. The public build currently
            supports wallet setup and Test funds.
          </p>
        </div>
        <a className="kj-phone" href="/screens/receipt-1920.webp">
          <Image src="/screens/receipt-390.webp" alt="Open the full Devnet receipt" width={390} height={844} unoptimized />
        </a>
      </section>
      <div className="kj-caption kj-wrap">
        <span>Finalized at 12:44 UTC · Slot 532266964</span>
        <a href={priceCredit}>Price data by CoinGecko</a>
      </div>
    </>
  );
}
