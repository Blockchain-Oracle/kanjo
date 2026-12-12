import { source } from '@/lib/source';
import { DocsBody, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/docs/page';
import { ThemeSwitch } from 'fumadocs-ui/layouts/shared/slots/theme-switch';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getMDXComponents } from '@/components/mdx';
import type { Metadata } from 'next';
import { createRelativeLink } from 'fumadocs-ui/mdx';
import { appUrl, getPageImageUrl, gitConfig } from '@/lib/shared';
import { guideGroups } from '@/lib/guide';
import { Brand } from '@/components/wordmark';
import { Menu } from '@/components/menu';
import { Icon } from '@/components/icon';
import { GuideSearch, Outline } from '@/components/guide-controls';

function Sidebar({ current }: { current: string }) {
  const groups = guideGroups();
  const developer = current.startsWith('/docs/build');
  return (
    <nav className="guide-topics" aria-label="All guides">
      <Link href="/docs" className="guide-index">
        Help center
      </Link>
      {groups
        .filter((group) => (group.icon === 'developer') === developer)
        .map((group) => (
          <div key={group.title}>
            <strong>{group.title}</strong>
            {group.pages.map(({ url, name }) => (
              <Link key={url} href={url} aria-current={url === current ? 'page' : undefined}>
                {name}
              </Link>
            ))}
          </div>
        ))}
      <div>
        <strong>{developer ? 'Examples' : 'Resources'}</strong>
        {developer ? <Link href="/docs/payments">Payment guide</Link> : <Link href="/docs/build">Developer docs</Link>}
        <Link href="/demo">Devnet checkout</Link>
        <a href={appUrl}>
          Open Kanjo <Icon name="external" size={15} />
        </a>
      </div>
    </nav>
  );
}

function GuideHeader({ current }: { current: string }) {
  const home = current === '/docs';
  const developer = current.startsWith('/docs/build');
  return (
    <header className="guide-header">
      <div>
        <Menu>
          <Sidebar current={current} />
        </Menu>
        <div className="guide-brand">
          <Link href="/" aria-label="Kanjo home">
            <Brand />
          </Link>
          <Link href={developer ? '/docs/build' : '/docs'}>{developer ? 'Docs' : 'Help'}</Link>
        </div>
        {!home && <GuideSearch />}
        <div className="guide-tools">
          <Link href={developer ? '/docs' : '/docs/build'}>{developer ? 'Help center' : 'Developer docs'}</Link>
          <ThemeSwitch />
          <a href={appUrl}>
            Open Kanjo <Icon name="external" size={16} />
          </a>
        </div>
      </div>
    </header>
  );
}

function HelpCenter() {
  return (
    <main className="guide-home" id="guide-content">
      <section className="guide-intro">
        <h1>How can we help?</h1>
        <GuideSearch full />
        <nav aria-label="Popular guides">
          <Link href="/docs/setup#get-devnet-test-funds">Get test funds</Link>
          <Link href="/docs/payments#request-money">Request USDC</Link>
          <Link href="/docs/markets#preview-a-swap">Swap tokens</Link>
        </nav>
      </section>
      <div className="guide-groups" id="choose-a-starting-point">
        {guideGroups().map((group) => (
          <section key={group.title} id={group.icon === 'developer' ? 'what-runs-where' : undefined}>
            <h2>
              <Icon name={group.icon} size={24} />
              {group.title}
            </h2>
            {group.pages.map(({ url, name }) => (
              <Link key={url} href={url}>
                {name}
                <Icon name="next" size={16} />
              </Link>
            ))}
          </section>
        ))}
        <section id="try-a-shop-payment">
          <h2>
            <Icon name="qr" size={24} />
            Try Kanjo
          </h2>
          <Link href="/demo">
            Follow a shop checkout <Icon name="next" size={16} />
          </Link>
          <a href={appUrl}>
            Open the web app <Icon name="external" size={16} />
          </a>
        </section>
      </div>
    </main>
  );
}

export default async function Page(props: PageProps<'/docs/[[...slug]]'>) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();
  const header = <GuideHeader current={page.url} />;
  if (page.url === '/docs')
    return (
      <>
        {header}
        <HelpCenter />
      </>
    );

  const { body: MDX, toc } = await page.data.load();
  const markdownUrl = '/llms.mdx' + page.url + '.md';
  const group = guideGroups().find((group) => group.pages.some((link) => link.url === page.url))!;
  const index = group.pages.findIndex((link) => link.url === page.url);
  const prev = group.pages[index - 1];
  const next = group.pages[index + 1];

  return (
    <>
      {header}
      <div className="guide-reader">
        <div className="guide-rail">
          <Sidebar current={page.url} />
        </div>
        <main id="guide-content">
          <div className="guide-crumb">
            <Link href="/docs">Help center</Link>
            <span>/</span>
            {group.title}
          </div>
          <h1>{page.data.title}</h1>
          <p className="guide-description">{page.data.description}</p>
          <Outline headings={toc.map(({ title, url, depth }) => ({ title, url, depth }))} />
          <DocsBody className="guide-body">
            <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
          </DocsBody>
          <nav className="guide-sequence" aria-label="Related guides">
            {prev && (
              <Link href={prev.url}>
                <Icon name="back" />
                {prev.name}
              </Link>
            )}
            {next && (
              <Link href={next.url}>
                {next.name}
                <Icon name="next" />
              </Link>
            )}
          </nav>
          <div className="guide-actions">
            <MarkdownCopyButton markdownUrl={markdownUrl} />
            <ViewOptionsPopover
              markdownUrl={markdownUrl}
              githubUrl={
                'https://github.com/' +
                gitConfig.user +
                '/' +
                gitConfig.repo +
                '/blob/' +
                gitConfig.branch +
                '/apps/site/content/docs/' +
                encodeURI(page.path)
              }
            />
          </div>
        </main>
      </div>
    </>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: PageProps<'/docs/[[...slug]]'>): Promise<Metadata> {
  const page = source.getPage((await props.params).slug);
  if (!page) notFound();
  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: { images: getPageImageUrl(page).url },
  };
}
