import { Icon } from './icon';
import Image from 'next/image';
import { priceCredit } from '@/lib/shared';

const screens = {
  wallet: 'Guest Home with search, watchlist and wallet setup',
  setup: 'Choices for setting up a wallet',
  request: 'Payment request with amount and currency',
  verify: 'USDC price and 24-hour market chart in Kanjo',
  receipt: 'Receipt for a Devnet shop charge paid using SOL',
  research: 'SKR price chart and token details',
  swap: 'USDC and Nvidia swap amounts with USD estimates',
  issuer: 'Tesla stock token price and trading actions',
  baskets: 'Tokenized stock baskets',
};

export function Capture({ screen, caption, phone = false }: { screen: keyof typeof screens; caption: string; phone?: boolean }) {
  const width = phone ? 390 : 1920;
  const path = '/screens/' + screen + '-' + width + '.webp';
  return (
    <details className="guide-image">
      <summary>
        <Icon name="phone" />
        View screen<span>{screens[screen]}</span>
        <Icon name="down" size={16} />
      </summary>
      <figure className="kj-proof">
        <div className={phone ? 'kj-phones' : ''}>
          <a href={path} aria-label={'Enlarge ' + screens[screen]} className="kj-shot" target="_blank" rel="noreferrer">
            <picture>
              {!phone && <source media="(max-width: 620px)" srcSet={'/screens/' + screen + '-390.webp'} />}
              <Image alt={screens[screen]} src={path} width={width} height={phone ? 844 : 1080} unoptimized />
            </picture>
          </a>
        </div>
        <figcaption>
          {caption} · <a href={priceCredit}>Price data by CoinGecko</a>
        </figcaption>
      </figure>
    </details>
  );
}

export function Diagram({ name }: { name: 'payment' | 'system' }) {
  const alt =
    name === 'system'
      ? 'Kanjo clients, wallet approval, API, PostgreSQL, workers, market data and Solana settlement'
      : 'The Devnet payment from the one-cent shop charge through wallet approval to one verified receipt';
  return (
    <figure className="kj-proof">
      {(['light', 'dark'] as const).map((mode) => {
        const path = '/diagrams/' + name + '-' + mode + '.png';
        return (
          <a className={'kj-shot kj-' + mode + '-only'} key={mode} href={path} target="_blank" rel="noreferrer">
            <Image width={1280} height={900} unoptimized src={path} alt={alt} />
          </a>
        );
      })}
      <figcaption>
        Open the diagram to enlarge it.
        {name === 'payment' && (
          <>
            {' '}
            <a href={priceCredit}>Price data by CoinGecko</a>
          </>
        )}
      </figcaption>
    </figure>
  );
}
