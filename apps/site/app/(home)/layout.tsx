import Link from 'next/link';
import { Brand } from '@/components/wordmark';
import { appUrl, priceCredit } from '@/lib/shared';
import './site.css';
export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <div className="kj-site">
      <a href="#content" className="kj-skip">
        Skip to content
      </a>
      <header className="kj-header kj-wrap">
        <Link href="/" aria-label="Kanjo home">
          <Brand />
        </Link>
        <nav aria-label="Main">
          <Link href="/#features">Features</Link>
          <Link href="/demo">Demo</Link>
          <Link href="/docs">Guide</Link>
        </nav>
        <a className="kj-open" href={appUrl}>
          Open app <span aria-hidden="true">↗</span>
        </a>
      </header>
      <main id="content">{children}</main>
      <footer className="kj-wrap kj-footer">
        <Link href="/">
          <Brand />
        </Link>
        <nav aria-label="Footer">
          <Link href="/docs/install">Install</Link>
          <Link href="/docs/privacy">Privacy</Link>
          <Link href="/docs/terms">Terms</Link>
          <Link href="/docs/build">Developers</Link>
        </nav>
        <a href={priceCredit}>Price data by CoinGecko</a>
      </footer>
    </div>
  );
}
