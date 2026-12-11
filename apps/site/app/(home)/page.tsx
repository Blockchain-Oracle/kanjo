import Link from 'next/link';

// Holding page until S10 builds the landing page in Ember.
export default function HomePage() {
  return (
    <main className="flex flex-col justify-center text-center flex-1 gap-4 px-6">
      <h1 className="text-3xl font-bold">Kanjo</h1>
      <p className="text-fd-muted-foreground">Ask in your currency. Get paid in USDC on Solana.</p>
      <p>
        <a href="https://app.kanjo.84.46.247.92.sslip.io" className="font-medium underline">
          Open the app
        </a>
        {' · '}
        <Link href="/docs" className="font-medium underline">
          Docs
        </Link>
      </p>
    </main>
  );
}
