import { llms, loader } from 'fumadocs-core/source';
import { appUrl, docsRoute, supportEmail } from './shared';
import { defineDocs } from 'fumadocs-mdx/macro';
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema';

const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: pageSchema,
  },
  meta: {
    schema: metaSchema,
  },
});

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [],
});

// Export links and captions in place of JSX for readers of the plain Markdown files.
function guideMarkdown(text: string) {
  return text
    .replaceAll('<OpenWebApp />', '[Open Kanjo on the web](' + appUrl + ')')
    .replaceAll('<Contact />', 'Email [' + supportEmail + '](mailto:' + supportEmail + ').')
    .replace(
      /<Capture screen="([\w-]+)"( phone)? caption="([^"]+)" \/>/g,
      (_, screen, phone, caption) => '[' + caption + '](/screens/' + screen + (phone ? '-390' : '-1920') + '.webp)',
    )
    .replace(/<Diagram name="(payment|system)" \/>/g, '[View the $1 diagram](/diagrams/$1-light.png)');
}

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${guideMarkdown(await page.data.getText('processed'))}`,
  // link to the files under `/llms.mdx`
  renderUrl: (item) => (/^\/.*\.(md|txt)$/.test(item.url) ? `/llms.mdx${item.url}` : item.url),
});
