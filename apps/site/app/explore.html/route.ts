import { landingPage } from '@/lib/landing';

export const dynamic = 'force-static';

export function GET() {
  return landingPage('explore.html/tour.html');
}
