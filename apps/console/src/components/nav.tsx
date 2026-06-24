import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { auth, signOut } from '@/lib/auth';

export async function Nav() {
  const session = await auth();
  const role = (session?.user as { role?: 'admin' | 'viewer' } | undefined)?.role ?? 'viewer';

  return (
    <header className="border-b">
      <nav className="container mx-auto flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-6">
          <Link href="/orders" className="text-lg font-semibold tracking-tight">
            Relay
          </Link>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/orders" className="hover:text-foreground transition-colors">
              Orders
            </Link>
            <Link href="/vendors" className="hover:text-foreground transition-colors">
              Vendors
            </Link>
            <Link href="/audit" className="hover:text-foreground transition-colors">
              Audit log
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {session?.user ? (
            <>
              <span className="text-muted-foreground">
                {session.user.email}{' '}
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                  {role}
                </span>
              </span>
              <form
                action={async () => {
                  'use server';
                  await signOut({ redirectTo: '/signin' });
                }}
              >
                <Button variant="ghost" size="sm" type="submit">
                  Sign out
                </Button>
              </form>
            </>
          ) : (
            <Link href="/signin">
              <Button size="sm">Sign in</Button>
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
