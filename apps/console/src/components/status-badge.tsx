import { Badge } from '@/components/ui/badge';

import type { FulfillmentStatus, OrderStatus } from '@relay/types';

const ORDER_VARIANT: Record<
  OrderStatus,
  'default' | 'secondary' | 'destructive' | 'success' | 'warning'
> = {
  received: 'secondary',
  splitting: 'warning',
  dispatched: 'default',
  completed: 'success',
  failed: 'destructive',
};

const FULFILLMENT_VARIANT: Record<
  FulfillmentStatus,
  'default' | 'secondary' | 'destructive' | 'success' | 'warning'
> = {
  pending: 'secondary',
  accepted: 'warning',
  rejected: 'destructive',
  shipped: 'default',
  delivered: 'success',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={ORDER_VARIANT[status]}>{status}</Badge>;
}

export function FulfillmentStatusBadge({ status }: { status: FulfillmentStatus }) {
  return <Badge variant={FULFILLMENT_VARIANT[status]}>{status}</Badge>;
}
