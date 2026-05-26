/**
 * Wire-level entity shapes. These are the serialized forms emitted by the API
 * and consumed by the console. They intentionally mirror the database rows
 * one-for-one, with `Date` fields encoded as ISO-8601 strings on the wire.
 */

export type OrderStatus =
  | 'received'
  | 'splitting'
  | 'dispatched'
  | 'completed'
  | 'failed';

export type FulfillmentStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'shipped'
  | 'delivered';

export interface Vendor {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  vendorId: string;
  sku: string;
  qty: number;
  priceCents: number;
}

export interface Order {
  id: string;
  customerEmail: string;
  totalCents: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
}

export interface Fulfillment {
  id: string;
  orderId: string;
  vendorId: string;
  vendor?: Pick<Vendor, 'id' | 'name' | 'slug'>;
  status: FulfillmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrderEventRecord {
  id: string;
  orderId: string;
  type: string;
  payload: Record<string, unknown>;
  occurredAt: string;
  idempotencyKey: string;
}
