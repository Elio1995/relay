import { Module } from '@nestjs/common';

import { AuthService } from './auth.service';

/**
 * Lightweight auth module — the demo's API is intentionally open in dev so the
 * console (which IS auth-gated) can talk to it without a token round-trip.
 *
 * What's here is the seam: AuthService exposes `resolveActor()` which the
 * controllers currently call with `null` everywhere, but in production would
 * receive a JWT-bearing request and return the actor's id + email for the
 * audit log.
 */
@Module({
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
