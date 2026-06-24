import { Nav } from '@/components/nav';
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
import { formatDateTime } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface AuditPageProps {
  searchParams: Promise<{ entityType?: string }>;
}

export default async function AuditPage({ searchParams }: AuditPageProps) {
  const params = await searchParams;
  const { entries, total } = await api.listAudit(100, 0);

  const filtered = params.entityType
    ? entries.filter((e) => e.entityType === params.entityType)
    : entries;

  return (
    <>
      <Nav />
      <main className="container mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle>Audit log</CardTitle>
            <CardDescription>
              {total} entries total. Append-only — every state change writes one row with the
              before/after snapshot.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                      No audit entries.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatDateTime(entry.occurredAt)}
                      </TableCell>
                      <TableCell>
                        {entry.actorEmail ?? (
                          <span className="text-muted-foreground">{entry.actorId ?? 'system'}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-xs">
                          {entry.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry.entityType}/{entry.entityId.slice(0, 8)}
                      </TableCell>
                      <TableCell>
                        <details className="text-xs">
                          <summary className="cursor-pointer text-muted-foreground">
                            before / after
                          </summary>
                          <div className="mt-1 grid gap-2 md:grid-cols-2">
                            <pre className="overflow-x-auto rounded bg-muted/40 p-2">
                              {JSON.stringify(entry.before, null, 2) ?? 'null'}
                            </pre>
                            <pre className="overflow-x-auto rounded bg-muted/40 p-2">
                              {JSON.stringify(entry.after, null, 2) ?? 'null'}
                            </pre>
                          </div>
                        </details>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
