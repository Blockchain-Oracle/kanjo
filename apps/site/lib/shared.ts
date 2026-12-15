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
