import { source } from './source';

const sections = [
  { title: 'Getting started', icon: 'wallet', match: /^\/docs\/(install|setup)$/ },
  { title: 'Payments', icon: 'payments', match: /^\/docs\/payments/ },
  { title: 'Markets', icon: 'markets', match: /^\/docs\/markets/ },
  { title: 'Account', icon: 'privacy', match: /^\/docs\/(privacy|terms)$/ },
  { title: 'Developers', icon: 'developer', match: /^\/docs\/build/ },
] as const;

// Keep the sidebar, article sequence and help center in the order set in meta.json.
export function guideGroups() {
  const pages = source.getPageTree().children.flatMap((node) => {
    if (node.type === 'page') return [node];
    if (node.type !== 'folder') return [];
    return [...(node.index ? [node.index] : []), ...node.children.filter((child) => child.type === 'page')];
  });
  const groups = sections.map(({ title, icon, match }) => ({
    title,
    icon,
    pages: pages.filter((page) => match.test(page.url)),
  }));
  const included = new Set(groups.flatMap((group) => group.pages.map((page) => page.url)));
  for (const page of source.getPages()) {
    if (page.url !== '/docs' && !included.has(page.url)) throw new Error('Missing guide section for ' + page.url);
  }
  return groups;
}
