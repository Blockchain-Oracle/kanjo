'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { priceCredit } from '@/lib/shared';
const items = [
  {
    label: 'Wallet',
    image: 'wallet',
    alt: 'Devnet guest wallet with search, test funds and a market watchlist',
    title: 'Start with a look around',
    body: 'Search for an asset or start a request before choosing a wallet. Switch to Devnet to practise with test funds.',
    to: '/docs/setup',
  },
  {
    label: 'Checkout',
    image: 'receipt',
    alt: 'A finalized Devnet shop receipt with the SOL swapped and USDC received',
    title: 'See what reached the shop',
    body: 'Check the receiving wallet, the fee and any account setup before paying. Both parties can open the same verified receipt.',
    to: '/demo',
  },
  {
    label: 'Markets',
    image: 'research',
    alt: 'Seeker market, 24-hour price chart and token checks',
    title: 'Look past the price',
    body: 'Inspect liquidity, large trades, holder concentration and mint permissions. Set an alert for the change you want to catch.',
    to: '/docs/markets',
  },
  {
    label: 'Stocks',
    image: 'issuer',
    alt: 'Tesla token average and comparison of issuers on Solana',
    title: 'Compare the actual tokens',
    body: 'A single stock can have several tokens on Solana. Compare their prices and liquidity, then inspect the mint or choose weights for a basket.',
    to: '/docs/markets/stocks',
  },
];
export function Showcase() {
  const [index, setIndex] = useState(0);
  const item = items[index];
  return (
    <section className="kj-feature kj-wrap" id="features" aria-label="Product tour">
      <div className="kj-switch">
        {items.map((v, i) => (
          <button key={v.label} type="button" aria-pressed={i === index} aria-controls="kj-chapter" onClick={() => setIndex(i)}>
            {v.label}
          </button>
        ))}
      </div>
      <div className="kj-chapter" id="kj-chapter" aria-live="polite" key={item.label}>
        <div>
          <span className="kj-label">0{index + 1} / 04</span>
          <h2>{item.title}</h2>
          <p>{item.body}</p>
          <Link className="kj-link" href={item.to}>
            See how it works <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div>
          <a className="kj-wide" href={'/screens/' + item.image + '-1920.webp'} target="_blank" rel="noreferrer">
            <picture>
              <source media="(max-width: 620px)" srcSet={'/screens/' + item.image + '-390.webp'} />
              <Image alt={item.alt} width={1920} height={1080} unoptimized src={'/screens/' + item.image + '-1920.webp'} />
            </picture>
          </a>
          <a className="kj-source" href={priceCredit}>
            Price data by CoinGecko
          </a>
        </div>
      </div>
    </section>
  );
}
