import { handlers } from '@/lib/auth';

// The `handlers` re-export means NextAuth owns /api/auth/* — sign-in, sign-out,
// session, csrf, callback. Don't add custom routes here; if you need one,
// nest it under /api/<your-name>/route.ts so Auth's matcher leaves it alone.
export const { GET, POST } = handlers;
