import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { appUrl, publicApp } from './shared';

// These standalone pages ship as HTML, with no React runtime. Use the same
// build-time wallet destination as the help center and the checkout recording.
export async function landingPage(file: 'index.html/home.html' | 'explore.html/tour.html') {
  const template = await readFile(join(process.cwd(), 'app', file), 'utf8');
  const url = new URL(appUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('NEXT_PUBLIC_KANJO_APP_URL requires an HTTP or HTTPS URL.');
  }
  const href = url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  const html = template
    .replaceAll('{{wallet}}', () => href)
    .replace(/<!-- public-qr -->([\s\S]*?)<!-- end-qr -->/g, (_, content) =>
      url.href === new URL(publicApp).href ? content : '',
    );
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
