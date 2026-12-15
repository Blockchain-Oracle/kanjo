import { appUrl, supportEmail } from '@/lib/shared';
import { Capture, Diagram } from './guide';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Capture,
    Diagram,
    OpenWebApp: () => <a href={appUrl}>Open Kanjo on the web</a>,
    Contact: () => (
      <p>
        Email <a href={'mailto:' + supportEmail}>{supportEmail}</a>.
      </p>
    ),
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
