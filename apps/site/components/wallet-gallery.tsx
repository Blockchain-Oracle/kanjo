'use client';

import Image from 'next/image';
import { useState, useRef } from 'react';

const screens = [
  ['wallet', 'Wallet', 'Home with wallet setup and token watchlist'],
  ['issuer', 'Stocks', 'Tesla stock token with price chart and trading actions'],
  ['receipt', 'Receipt', 'Verified USDC payment on Devnet'],
  ['research', 'Crypto', 'Seeker with price history and alerts'],
  ['swap', 'Swap', 'USDC to NVDAx with an estimate in dollars on each side'],
] as const;

export function WalletGallery() {
  const [active, select] = useState(0);
  const count = screens.length;
  const drag = useRef<{ x: number; y: number } | null>(null);
  const shift = (delta: number) => select((i) => (i + delta + count) % count);
  return (
    <div
      className="kj-gallery"
      role="region"
      aria-label="Kanjo app previews"
      aria-roledescription="carousel"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          shift(e.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <div className="kj-sun" aria-hidden="true" />
      <div
        className="kj-deck"
        onTouchStart={(e) => {
          const p = e.touches[0];
          drag.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
        }}
        onTouchCancel={() => {
          drag.current = null;
        }}
        onTouchEnd={(e) => {
          if (!drag.current) return;
          const dx = e.changedTouches[0].clientX - drag.current.x;
          const dy = e.changedTouches[0].clientY - drag.current.y;
          drag.current = null;
          if (Math.abs(dx) > 42 && Math.abs(dx) > 1.3 * Math.abs(dy)) shift(dx < 0 ? 1 : -1);
        }}
      >
        {screens.map(([image, label, alt], i) => {
          const pos = ((i - active + count + 2) % count) - 2;
          return (
            <button
              key={image}
              type="button"
              data-slot={pos}
              className="kj-sample"
              tabIndex={pos === 0 ? 0 : -1}
              aria-label={pos === 0 ? 'Next preview' : 'Show ' + label.toLowerCase() + ' preview'}
              onClick={() => (pos ? select(i) : shift(1))}
            >
              <span className="kj-phone">
                <Image
                  width={390}
                  height={844}
                  src={'/screens/' + image + '-390.webp'}
                  alt={alt}
                  draggable={false}
                  loading="eager"
                  unoptimized
                />
              </span>
            </button>
          );
        })}
      </div>
      <div className="kj-reel-controls">
        <button type="button" aria-label="Previous screen" onClick={() => shift(-1)}>
          ←
        </button>
        <span aria-live="polite" aria-atomic="true">
          {screens[active][1]}
          <span className="sr-only">. {screens[active][2]}</span>
        </span>
        <button type="button" aria-label="Next screen" onClick={() => shift(1)}>
          →
        </button>
      </div>
    </div>
  );
}
