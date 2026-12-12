'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icon';
import { WalletScreen } from './wallet-gallery';

const stories = [
  {
    label: 'Payments',
    title: 'Ask in your currency. Get paid in USDC.',
    body: 'Enter an amount and share a link or QR code. Your customer can pay with a supported token. You both get a receipt.',
    action: 'See a Devnet checkout',
    href: '/demo',
    screen: 'receipt',
  },
  {
    label: 'Swaps',
    title: 'Know what you’ll receive.',
    body: 'Enter either amount to see the other side of the swap. Compare the dollar values and check the minimum you’ll receive before you approve.',
    action: 'Preview a swap',
    href: '/docs/markets#preview-a-swap',
    screen: 'swap',
  },
  {
    label: 'Stocks',
    title: 'Build your own basket.',
    body: 'Pick up to five tokenized stocks, set their weights and review each trade. You can also borrow USDC against eligible holdings.',
    action: 'Explore stocks and loans',
    href: '/docs/markets/stocks',
    screen: 'stocks',
  },
] as const;

export function Showcase() {
  const tour = useRef<HTMLElement>(null);
  const [current, select] = useState(0);

  useEffect(() => {
    const chapters = Array.from(tour.current!.querySelectorAll('article'));
    const enabled = matchMedia('(min-width: 861px) and (min-height: 540px) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    function paint() {
      frame = 0;
      if (!enabled.matches) return;
      const next = chapters.findIndex((chapter) => chapter.getBoundingClientRect().bottom > innerHeight / 2);
      select(next < 0 ? chapters.length - 1 : next);
    }
    function refresh() {
      if (!frame && enabled.matches) frame = requestAnimationFrame(paint);
    }
    refresh();
    window.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh);
    enabled.addEventListener('change', refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', refresh);
      window.removeEventListener('resize', refresh);
      enabled.removeEventListener('change', refresh);
    };
  }, []);

  return (
    <section id="features" aria-label="Features" ref={tour} className="kj-tour kj-wrap">
      <div className="kj-stage" aria-hidden="true">
        {stories.map(({ screen }, index) => (
          <div key={screen} data-current={current === index}>
            <WalletScreen name={screen} />
          </div>
        ))}
      </div>
      <div>
        {stories.map(({ label, title, body, action, href, screen }) => (
          <article key={screen}>
            <div>
              <span className="kj-label">{label}</span>
              <h2>{title}</h2>
              <p>{body}</p>
              <Link className="kj-link" href={href}>
                {action}
                <Icon name="next" />
              </Link>
            </div>
            <div className="kj-mobile-shot">
              <WalletScreen name={screen} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
