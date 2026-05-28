/**
 * Idempotency-key derivation.
 *
 * The bus does NOT, on its own, deduplicate. It just delivers — possibly more
 * than once if a publisher retries. The contract is that every handler must
 * persist a row in `OrderEvent` keyed by `idempotencyKey` BEFORE doing any
 * side-effectful work, and check for an existing row first. The DB's unique
 * constraint is the source of truth for "have I seen this?".
 *
 * Keys are deliberately deterministic and human-readable so they show up nicely
 * in logs and the audit table:
 *
 *   order.received:<orderId>
 *   fulfillment.created:<orderId>:<vendorId>
 *   fulfillment.dispatched:<fulfillmentId>
 *
 * Production would replace this with a UUIDv7 emitted by the producer and
 * propagated through Pub/Sub message attributes, but for an in-process bus the
 * deterministic form is easier to reason about and easier to test.
 */

import type { EventType } from '@relay/types';

export interface IdempotencyKeyParts {
  type: EventType;
  /** Required: the order this event belongs to. */
  orderId: string;
  /** Optional: a vendor id, for fulfillment-scoped events. */
  vendorId?: string;
  /** Optional: a fulfillment id, for fulfillment.dispatched / .delivered. */
  fulfillmentId?: string;
}

export function deriveIdempotencyKey(parts: IdempotencyKeyParts): string {
  const segments: string[] = [parts.type, parts.orderId];
  if (parts.vendorId) {
    segments.push(parts.vendorId);
  }
  if (parts.fulfillmentId) {
    segments.push(parts.fulfillmentId);
  }
  return segments.join(':');
}
