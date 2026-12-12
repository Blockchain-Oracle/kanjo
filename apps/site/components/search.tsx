'use client';
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { useMemo } from 'react';
import { useStaticSearch } from 'fumadocs-core/search/client';
import { useI18n } from 'fumadocs-ui/contexts/i18n';

const suggested = [
  ['Set up or recover a wallet', '/docs/setup#choose-a-wallet'],
  ['Get Devnet test funds', '/docs/setup#get-devnet-test-funds'],
  ['Request a payment', '/docs/payments#request-money'],
  ['Preview a swap', '/docs/markets#preview-a-swap'],
  ['Run Kanjo locally', '/docs/build/local'],
].map(([content, url]) => ({ type: 'page' as const, id: url, content, url }));

export default function DefaultSearchDialog(props: SharedProps) {
  const { locale } = useI18n();
  const search = useStaticSearch({
    locale,
  });

  // Keep the page context in the list, but jump to the best matching section on Enter.
  const items = useMemo(() => {
    if (!search.data) return undefined;
    const { items } = search.data;
    return items.map((item, i) => {
      if (item.type !== 'page') return item;
      const hit = items[i + 1];
      if (!hit || hit.type === 'page' || hit.type === 'table' || !hit.url.startsWith(item.url + '#')) return item;
      return { ...item, url: hit.url };
    });
  }, [search.data]);

  return (
    <SearchDialog {...search} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList items={items} defaultItems={suggested} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
