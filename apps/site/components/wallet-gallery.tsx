'use client';

import { useTheme } from 'next-themes';
import { useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';

const labels = {
  wallet: 'Kanjo Home with wallet setup and a Devnet watchlist',
  receipt: 'Verified USDC shop receipt on Solana Devnet',
  swap: 'Swapping 100 USDC for a tokenized Nvidia position, with both USD estimates',
  stock: 'Nvidia stock token price chart and trading actions',
  stocks: 'Stocks in Explore, with baskets and loans',
  solana: 'SOL price chart with the Set alert action',
};

export type Screen = keyof typeof labels;

const noSubscribe = () => () => {};
const mounted = () => true;
const server = () => false;

export function WalletScreen({ name, priority = false }: { name: Screen; priority?: boolean }) {
  const { resolvedTheme } = useTheme();
  // Match the system in the static HTML, then respect the preference chosen in Help.
  const hydrated = useSyncExternalStore(noSubscribe, mounted, server);
  const media = !hydrated ? '(prefers-color-scheme: dark)' : resolvedTheme === 'dark' ? 'all' : 'not all';
  return (
    <picture className="kj-screen">
      <source media={media} srcSet={'/screens/' + name + '-dark.webp'} />
      <Image
        alt={labels[name]}
        src={'/screens/' + name + '-light.webp'}
        draggable={false}
        width={390}
        height={824}
        unoptimized
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
      />
    </picture>
  );
}

const deck: Screen[] = ['wallet', 'receipt', 'swap', 'solana', 'stock'];

export function WalletGallery() {
  const [active, setActive] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const move = (by: number) => setActive((index) => (index + by + deck.length) % deck.length);
  return (
    <div
      className="kj-art"
      role="region"
      aria-roledescription="carousel"
      aria-label="Wallet screens"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowRight' ? 1 : -1);
      }}
      onTouchStart={(event) => {
        const finger = event.touches[0];
        start.current = event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
      }}
      onTouchCancel={() => {
        start.current = null;
      }}
      onTouchEnd={(event) => {
        if (!start.current) return;
        const dx = event.changedTouches[0].clientX - start.current.x;
        const dy = event.changedTouches[0].clientY - start.current.y;
        start.current = null;
        if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.3)) move(dx < 0 ? 1 : -1);
      }}
    >
      {[-1, 1, 0].map((side) => {
        const name = deck[(active + side + deck.length) % deck.length];
        return (
          <button
            key={side}
            type="button"
            data-side={side}
            tabIndex={side ? -1 : 0}
            aria-label={side === -1 ? 'Previous screen' : side === 1 ? 'Next screen' : 'Show next wallet screen'}
            onClick={() => move(side || 1)}
          >
            <WalletScreen name={name} priority />
          </button>
        );
      })}
      <span className="sr-only" aria-live="polite">
        {labels[deck[active]]}
      </span>
    </div>
  );
}
