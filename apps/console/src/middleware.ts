import NextAuth from 'next-auth';

import { authConfig } from '@/auth.config';

/**
 * Loads ONLY the edge-safe auth config — no database, no Node imports. The
 * matcher excludes `/api/auth/*` so NextAuth's own routes work without an
 * infinite loop, and `_next/*` so static assets aren't gated.
 */
export const { auth: middleware } = NextAuth(authConfig);

export const config = {
  matcher: ['/((?!api/auth|_next/static|_next/image|favicon.ico).*)'],
};
