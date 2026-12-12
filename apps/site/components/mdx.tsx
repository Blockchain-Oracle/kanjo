import { appUrl } from '@/lib/shared';
import { Capture, Diagram } from './guide';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Capture,
    Diagram,
    OpenWebApp: () => <a href={appUrl}>Open Kanjo on the web</a>,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
