import { createGetUrl } from 'fumadocs-core/source';

export const appName = 'Kanjo';
export const docsRoute = '/docs';
export const docsImageRoute = '/og/docs';

export const gitConfig = {
  user: 'Blockchain-Oracle',
  repo: 'kanjo',
  branch: 'main',
};

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, 'image.png'];

  return { segments, url: getImageUrl(segments, page.locale) };
}

export const publicApp = 'https://app.kanjo.84.46.247.92.sslip.io';
export const appUrl = process.env.NEXT_PUBLIC_KANJO_APP_URL || publicApp;
export const siteUrl = 'https://kanjo.84.46.247.92.sslip.io';
/** Public support address, shown on the privacy and terms pages and in the app store listing. */
export const supportEmail = 'blockchainoracle.dev@gmail.com';
export const priceCredit = 'https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral';
export const checkoutProof =
  'https://explorer.solana.com/tx/4Y391E3fMu82JtKkkUKNhjqwUghwL6TEDDm2RHRJYM4k7XX4vrmQD5QsQQH6dSi8Kfb2RVaa8p9Fw2UQBWCt8h18?cluster=devnet';
