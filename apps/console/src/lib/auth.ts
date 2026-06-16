import NextAuth, { type User } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

import { authConfig } from '@/auth.config';

/**
 * Full Auth.js config — Node runtime only. Imported by route handlers and
 * server components, NEVER by middleware (which would pull this and its deps
 * into the Edge bundle and explode at runtime).
 *
 * Demo authentication: any email + any password is accepted. Whether the user
 * is `admin` or `viewer` is determined by whether their email is in the
 * comma-separated ADMIN_EMAILS env var.
 */

function isAdmin(email: string): boolean {
  const admins = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.toLowerCase());
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  session: { strategy: 'jwt' },
  providers: [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      authorize: async (credentials) => {
        const email = String(credentials?.email ?? '').toLowerCase();
        if (!email || !email.includes('@')) {
          return null;
        }
        // Demo: any non-empty password is accepted. Replace with a real
        // backend lookup + password verification when you're ready to wire it
        // up.
        const role: 'admin' | 'viewer' = isAdmin(email) ? 'admin' : 'viewer';
        const user: User & { role: 'admin' | 'viewer' } = {
          id: email,
          email,
          name: email.split('@')[0] ?? email,
          role,
        };
        return user;
      },
    }),
  ],
});
