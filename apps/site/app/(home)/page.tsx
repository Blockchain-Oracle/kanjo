import Link from 'next/link';
import { WalletScreen, WalletGallery } from '@/components/wallet-gallery';
import { Showcase } from '@/components/showcase';
import { Icon } from '@/components/icon';
import { appUrl, priceCredit } from '@/lib/shared';

const shortcuts = [
  ['Set a price alert', '/docs/markets/alerts#set-an-alert', 'solana'],
  ['Run a shop counter', '/docs/payments/shop', 'receipt'],
  ['Trade a stock token', '/docs/markets/stocks#trade-a-stock-token', 'stock'],
] as const;

const questions = [
  [
    'Can I try Kanjo without a wallet?',
    <>
      Yes. Search for a token or stock, check a price or draft a payment request. <Link href="/docs/setup">Set up a wallet</Link>{' '}
      when you’re ready to send or receive funds.
    </>,
  ],
  [
    'Where can I get the app?',
    <>
      Open Kanjo in a browser on your phone or computer. The public build covers wallet setup and test funds. Payments and trading
      shown here use the development build. <Link href="/docs/install">Check Android, iPhone and web access</Link>.
    </>,
  ],
  [
    'How do I try a payment?',
    <>
      Start with the <Link href="/demo">recorded shop checkout</Link>. To try your own, use two wallets on Devnet with the{' '}
      <Link href="/docs/build/local">local build</Link>. Devnet tokens have no cash value.
    </>,
  ],
  [
    'What happens if I lose my phone?',
    <>
      It depends on how you set up your wallet. Use the same sign-in method or restore your external wallet in its original app.{' '}
      <Link href="/docs/setup">Find your recovery steps</Link>.
    </>,
  ],
] as const;

function OpenApp() {
  return (
    <a className="kj-cta" href={appUrl}>
      Open Kanjo <Icon name="external" />
    </a>
  );
}

export default function HomePage() {
  return (
    <>
      <section className="kj-hero">
        <div className="kj-wrap">
          <div className="kj-copy">
            <h1>
              Pay and trade
              <br /> with one
              <br /> Solana wallet.
            </h1>
            <p>Request USDC, swap tokens and buy tokenized stocks in Kanjo.</p>
            <div className="kj-actions">
              <OpenApp />
              <Link href="/demo" className="kj-secondary">
                <Icon name="qr" />
                See checkout
              </Link>
            </div>
          </div>
          <WalletGallery />
        </div>
      </section>
      <div className="kj-caption kj-wrap">
        <span>Development build · 12 Dec 2026</span>
        <a href={priceCredit}>Price data by CoinGecko</a>
      </div>
      <Showcase />
      <section className="kj-more kj-wrap">
        <h2>More you can do with Kanjo</h2>
        <div>
          {shortcuts.map(([label, href, screen]) => (
            <Link href={href} key={label}>
              <span>
                {label}
                <Icon name="next" size={22} />
              </span>
              <WalletScreen name={screen} />
            </Link>
          ))}
        </div>
      </section>
      <section className="kj-questions kj-wrap">
        <div>
          <h2>Questions?</h2>
          <Link className="kj-link" href="/docs">
            Visit the help center
            <Icon name="next" />
          </Link>
        </div>
        <div>
          {questions.map(([title, body]) => (
            <details key={title}>
              <summary>
                {title}
                <Icon name="plus" size={23} />
              </summary>
              <p>{body}</p>
            </details>
          ))}
        </div>
      </section>
      <div className="kj-start kj-wrap">
        <h2>Get Kanjo</h2>
        <div className="kj-actions">
          <OpenApp />
          <Link className="kj-secondary" href="/docs/install">
            <Icon name="phone" />
            Device guide
          </Link>
        </div>
      </div>
    </>
  );
}
