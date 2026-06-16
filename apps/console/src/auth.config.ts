import type { NextAuthConfig } from 'next-auth';

/**
 * Edge-safe Auth.js config — used by middleware. Anything that needs Node-only
 * dependencies (database adapters, bcrypt, etc.) lives in `src/lib/auth.ts`.
 *
 * Pattern stolen wholesale from the Next.js auth.js docs and worth keeping
 * intact: middleware is loaded into the Edge runtime, and Node imports there
 * cause cryptic build errors at runtime, not build time.
 */
export const authConfig = {
  pages: {
    signIn: '/signin',
  },
  providers: [
    /* Real providers added in src/lib/auth.ts so they aren't bundled into Edge. */
  ],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = Boolean(auth?.user);
      const isOnSignin = nextUrl.pathname === '/signin';
      const isPublicAsset =
        nextUrl.pathname.startsWith('/_next') ||
        nextUrl.pathname === '/favicon.ico' ||
        nextUrl.pathname.startsWith('/api/auth');

      if (isPublicAsset) return true;
      if (isOnSignin) {
        if (isLoggedIn) {
          return Response.redirect(new URL('/orders', nextUrl));
        }
        return true;
      }
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.role = (user as { role?: 'admin' | 'viewer' }).role ?? 'viewer';
      }
      return token;
    },
    session({ session, token }) {
      if (token.role) {
        (session.user as { role?: 'admin' | 'viewer' }).role = token.role as 'admin' | 'viewer';
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
