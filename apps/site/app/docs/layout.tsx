import { source } from '@/lib/source';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { baseOptions } from '@/lib/layout.shared';

const sections = [
  ['Guide', '/docs'],
  ['Payments', '/docs/payments'],
  ['Markets', '/docs/markets'],
  ['Build', '/docs/build'],
] as const;
export default function Layout({ children }: LayoutProps<'/docs'>) {
  const urls = source.getPages().map((page) => page.url);
  const tabs = sections.map(([title, url]) => ({
    title,
    url,
    urls: new Set(
      urls.filter(
        (path) =>
          (sections.slice(1).find(([, prefix]) => path === prefix || path.startsWith(prefix + '/'))?.[1] ?? '/docs') === url,
      ),
    ),
  }));
  return (
    <DocsLayout tree={source.getPageTree()} tabMode="top" tabs={tabs} {...baseOptions()}>
      {children}
    </DocsLayout>
  );
}
