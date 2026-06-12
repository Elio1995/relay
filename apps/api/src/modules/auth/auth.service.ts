import { Injectable } from '@nestjs/common';

export interface Actor {
  id: string | null;
  email: string | null;
}

/**
 * Stand-in for real authentication. In production the controllers would call
 * `resolveActor(req)` to extract a verified JWT subject; here the function is
 * a typed stub so the service-layer signatures don't change when we wire it
 * up.
 */
@Injectable()
export class AuthService {
  // biome-ignore lint/suspicious/useAwait: kept async so the wired version doesn't change signatures
  async resolveActor(_token: string | null): Promise<Actor> {
    return { id: null, email: null };
  }
}
