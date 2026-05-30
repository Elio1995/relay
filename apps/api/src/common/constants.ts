/**
 * Cross-cutting constants. Anything wider than one module lives here so we
 * don't grow a forest of tiny shared modules.
 */

export const ORDER_STATUS = ['received', 'splitting', 'dispatched', 'completed', 'failed'] as const;
export type OrderStatusValue = (typeof ORDER_STATUS)[number];

export const FULFILLMENT_STATUS = [
  'pending',
  'accepted',
  'rejected',
  'shipped',
  'delivered',
] as const;
export type FulfillmentStatusValue = (typeof FULFILLMENT_STATUS)[number];

/**
 * Allowed forward transitions. The order service consults this map before
 * mutating an order's status — and the audit log captures any rejection so
 * "why didn't the order advance?" is debuggable from the timeline alone.
 */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatusValue, OrderStatusValue[]> = {
  received: ['splitting', 'failed'],
  splitting: ['dispatched', 'failed'],
  dispatched: ['completed', 'failed'],
  completed: [],
  failed: [],
};

export const FULFILLMENT_STATUS_TRANSITIONS: Record<
  FulfillmentStatusValue,
  FulfillmentStatusValue[]
> = {
  pending: ['accepted', 'rejected'],
  accepted: ['shipped', 'rejected'],
  shipped: ['delivered'],
  rejected: [],
  delivered: [],
};
