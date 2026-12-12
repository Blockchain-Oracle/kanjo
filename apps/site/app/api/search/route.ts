import { source } from '@/lib/source';
import { createFromSource } from 'fumadocs-core/search/server';

export const revalidate = false;

export const { staticGET: GET } = createFromSource(source, {
  language: 'english',
  async buildIndex(page) {
    const { title, description } = page.data;
    const { headings, contents } = await page.data.structuredData();
    const home = page.url === '/docs';
    return {
      id: page.url,
      url: page.url,
      title,
      // The directory repeats article titles. Its links should never outrank the actual guide.
      description: home ? undefined : description,
      structuredData: home
        ? { headings: [], contents: [] }
        : {
            headings,
            contents: contents
              .filter(({ content }) => !/^<(Capture|Diagram)\b/.test(content))
              .map((row) => ({ ...row, content: row.content.replace('<OpenWebApp />', 'Open Kanjo on the web') })),
          },
    };
  },
});
