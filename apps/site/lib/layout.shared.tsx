import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { Brand } from '@/components/wordmark';
import { appUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: <Brand />, url: '/' },
    links: [
      { text: 'Demo', url: '/demo' },
      { type: 'button', text: 'Open Kanjo', url: appUrl, external: true },
    ],
  };
}
