import Link from 'next/link';

import { Button } from '@/components/ui/button';

export default function HomePage() {
  return (
    <main className="container mx-auto flex min-h-screen flex-col items-center justify-center gap-8 px-6 text-center">
      <div className="space-y-3">
        <h1 className="text-4xl font-semibold tracking-tight">Relay</h1>
        <p className="max-w-xl text-muted-foreground">
          Order coordination for a multi-vendor marketplace. Receives orders, splits them into
          vendor-specific fulfillments, emits an event stream, and keeps an immutable audit trail.
        </p>
      </div>
      <Link href="/orders">
        <Button size="lg">Open console</Button>
      </Link>
    </main>
  );
}
