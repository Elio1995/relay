import { notFound } from 'next/navigation';

import { Nav } from '@/components/nav';
import { FulfillmentStatusBadge, OrderStatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api } from '@/lib/api';
import { formatCents, formatDateTime } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrderDetailPage({ params }: PageProps) {
  const { id } = await params;

  let data: Awaited<ReturnType<typeof api.getOrder>>;
  try {
    data = await api.getOrder(id);
  } catch {
    notFound();
  }

  const { order, fulfillments, events } = data;

  return (
    <>
      <Nav />
      <main className="container mx-auto space-y-6 px-4 py-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-mono text-sm text-muted-foreground">{order.id}</h1>
            <p className="text-2xl font-semibold">{order.customerEmail}</p>
            <p className="text-muted-foreground">
              {formatCents(order.totalCents)} · created {formatDateTime(order.createdAt)}
            </p>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Items</CardTitle>
            <CardDescription>One row per line item; vendor split happens here.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(order.items ?? []).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.sku}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {item.vendorId.slice(0, 8)}
                    </TableCell>
                    <TableCell className="text-right">{item.qty}</TableCell>
                    <TableCell className="text-right">{formatCents(item.priceCents)}</TableCell>
                    <TableCell className="text-right">
                      {formatCents(item.qty * item.priceCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fulfillments</CardTitle>
            <CardDescription>
              One row per vendor. Each is processed independently and the order completes when all
              of them have shipped.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fulfillments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                      No fulfillments yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  fulfillments.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell className="font-mono text-xs">{f.id.slice(0, 8)}</TableCell>
                      <TableCell>{f.vendor?.name ?? f.vendorId.slice(0, 8)}</TableCell>
                      <TableCell>
                        <FulfillmentStatusBadge status={f.status} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateTime(f.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Event timeline</CardTitle>
            <CardDescription>
              Append-only log of every event emitted for this order. The idempotency key is the
              load-bearing piece: a duplicate event lookup hits this row and exits.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {events.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">No events yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l pl-4">
                {events.map((evt) => (
                  <li key={evt.id} className="relative">
                    <span className="absolute -left-[1.30rem] top-1.5 h-2 w-2 rounded-full bg-primary" />
                    <div className="flex flex-wrap items-baseline gap-2">
                      <Badge variant="outline" className="font-mono text-xs">
                        {evt.type}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(evt.occurredAt)}
                      </span>
                    </div>
                    <pre className="mt-1 overflow-x-auto rounded-md bg-muted/40 p-2 text-xs">
                      {JSON.stringify(evt.payload, null, 2)}
                    </pre>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      key: {evt.idempotencyKey}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
