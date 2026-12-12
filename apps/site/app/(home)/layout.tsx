import Link from 'next/link';
import { Brand } from '@/components/wordmark';
import { GetKanjo } from '@/components/get-kanjo';
import { Menu } from '@/components/menu';
import { priceCredit } from '@/lib/shared';
import './site.css';

function Navigation() {
  return (
    <nav aria-label="Main">
      <Link href="/#features">Features</Link>
      <Link href="/demo">Checkout</Link>
      <Link href="/docs/build">Docs</Link>
      <Link href="/docs">Help</Link>
    </nav>
  );
}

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
        <Navigation />
        <GetKanjo />
        <Menu>
          <Navigation />
        </Menu>
      </header>
      <main id="content">{children}</main>
      <footer className="kj-wrap kj-footer">
        <Link href="/">
          <Brand />
        </Link>
        <nav aria-label="Footer">
          <Link href="/docs/install">Install</Link>
          <Link href="/docs">Help center</Link>
          <Link href="/docs/build">Developer docs</Link>
          <Link href="/docs/privacy">Privacy</Link>
          <Link href="/docs/terms">Terms</Link>
        </nav>
        <a href={priceCredit}>Price data by CoinGecko</a>
      </footer>
    </div>
  );
}
