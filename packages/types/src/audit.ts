/**
 * Audit log entry shapes.
 *
 * Every state change in Relay produces an immutable audit row. `before` and
 * `after` are jsonb snapshots of the entity at the moment of the change — we
 * never compute a diff client-side. Storing both is intentionally redundant
 * for the demo so the console can show a "what changed" view without joining
 * back through event history.
 */

export type AuditAction =
  | 'order.create'
  | 'order.update'
  | 'order.status.transition'
  | 'fulfillment.create'
  | 'fulfillment.status.transition'
  | 'vendor.create'
  | 'vendor.update'
  | 'event.emit';

export type AuditEntityType = 'order' | 'fulfillment' | 'vendor' | 'event';

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  occurredAt: string;
}

export interface AuditListResponse {
  entries: AuditLogEntry[];
  total: number;
}
