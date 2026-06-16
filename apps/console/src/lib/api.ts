import type {
  AuditListResponse,
  Fulfillment,
  Order,
  OrderEventRecord,
  OrderListResponse,
  Vendor,
} from '@relay/types';

/**
 * Typed API client. Always called from server components / route handlers so
 * we never expose the API URL to the browser bundle.
 *
 * Errors thrown here bubble up to Next.js's error boundary, which renders the
 * nearest `error.tsx`. Callers should NOT swallow them.
 */

const API_URL = process.env.RELAY_API_URL ?? 'http://localhost:4000';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`GET ${path} → ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export const api = {
  listOrders: () => get<OrderListResponse>('/orders'),
  getOrder: (id: string) =>
    get<{
      order: Order;
      fulfillments: Fulfillment[];
      events: OrderEventRecord[];
    }>(`/orders/${id}`),
  listVendors: () => get<Vendor[]>('/vendors'),
  listAudit: (limit = 100, offset = 0) =>
    get<AuditListResponse>(`/audit?limit=${limit}&offset=${offset}`),
};
