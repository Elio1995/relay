# Architecture

This is the deep-dive companion to the [README](./README.md). The README covers the user-facing story; this file covers the design decisions and the invariants the codebase enforces.

## Domain model

Six entities, six tables. All identifiers are uuid v4.

```
┌──────────┐  1     N  ┌────────────┐  N     1  ┌──────────┐
│  orders  │ ─────────▶│ order_items│◀───────── │ vendors  │
└────┬─────┘           └────────────┘           └────┬─────┘
     │                                               │
     │ 1                                          N  │
     ▼                                               │
┌──────────────┐  N     1                            │
│ fulfillments │ ───────────────────────────────────▶│
└──────────────┘                                    
     ▲
     │ (logical association via order_id)
     │
┌──────────────┐
│ order_events │  append-only, idempotency_key UNIQUE
└──────────────┘
┌──────────────┐
│  audit_logs  │  append-only, no foreign keys (polymorphic)
└──────────────┘
```

Field-level details live in `apps/api/src/modules/**/*.entity.ts`. The two non-obvious choices:

1. **`order_items.vendor_id` is a FK, not a soft reference.** Each line item belongs to exactly one vendor; the splitter groups by that column. Putting the FK on the line item rather than carrying a side table is simpler and matches the read pattern (group-by) we always perform.
2. **`audit_logs` has no foreign keys.** It's polymorphic on `entity_type`. The trade-off: we can't `JOIN` to the entity it describes from SQL, but we never want to — the row already carries a `before` / `after` snapshot of the entity at that moment in time.

## Event flow

```
[client]
   │  POST /orders
   ▼
[OrdersController.create]
   │
   ▼
[OrdersService.create]                                  ← transaction T1
   ├── persist Order
   ├── persist OrderItems
   ├── audit: order.create
   └── EventsService.emit(order.received)               
         ├── INSERT order_events (idempotency_key UNIQUE)
         ├── audit: event.emit
         └── EventBus.publish(order.received)           ← still in T1; T1 commits
                                  │
                                  ▼
[OrdersHandlers.onOrderReceived]                        ← transaction T2
   ├── check eventsService.wasProcessed(order.split:<id>) — short-circuit if yes
   ├── ordersService.transitionStatus(id, 'splitting')
   ├── for each vendor: fulfillmentsService.createInTransaction(...)
   ├── for each fulfillment: EventsService.emit(fulfillment.created, …)
   └── EventsService.emit(order.split, …)               ← T2 commits
                                  │
                                  ▼ (one publish per vendor)
[OrdersHandlers.onFulfillmentCreated]                   ← transaction T3 per fulfillment
   ├── check wasProcessed(fulfillment.dispatched:<orderId>:<fulfillmentId>)
   ├── fulfillmentsService.transitionStatus(fulfillmentId, 'accepted')
   ├── fulfillmentsService.transitionStatus(fulfillmentId, 'shipped')
   └── EventsService.emit(fulfillment.dispatched, …)
                                  │
                                  ▼
[OrdersHandlers.onFulfillmentDispatched]                ← transaction T4
   ├── load all fulfillments for the order
   ├── if all are shipped/delivered:
   │   ├── ordersService.transitionStatus(orderId, 'dispatched')
   │   ├── EventsService.emit(order.dispatched, …)
   │   ├── ordersService.transitionStatus(orderId, 'completed')
   │   └── EventsService.emit(order.completed, …)
```

T1 through T4 are independent transactions. The bus publish in T1 happens *before* T1 commits — which sounds dangerous, but it's safe because the publish is synchronous in our in-process bus and any handler exception throws back into T1, rolling the whole thing back. If we swap to GCP Pub/Sub, this becomes the "publish after commit" pattern (using the [outbox](https://microservices.io/patterns/data/transactional-outbox.html)): emit-to-outbox inside the transaction, separate poller drains the outbox to Pub/Sub.

## Idempotency strategy

A handler must produce the same observable outcome whether it runs once or N times. The design has three lines of defense:

1. **`wasProcessed()` check up front.** Every handler computes the idempotency key of the event it's about to *produce* and looks for an existing `order_events` row. If one is found, the handler short-circuits.
2. **`EventsService.emit()` is itself idempotent.** Before inserting, it queries `order_events` by `idempotency_key`. A second emit with the same key is a logged no-op.
3. **The UNIQUE constraint on `order_events.idempotency_key`.** If two concurrent handlers race past the check, exactly one wins the insert. The other gets a duplicate-key error from Postgres, which surfaces as a 409 — and the audit log shows which one won.

The keys themselves are deterministic and human-readable. See `packages/events/src/idempotency.ts`. Examples:

- `order.received:5b3e8b54-...`
- `fulfillment.created:5b3e8b54-...:atlas-apparel-uuid`
- `fulfillment.dispatched:5b3e8b54-...:f-uuid-1`

Deterministic keys mean you can search the audit log by key and reconstruct exactly what happened — including the order in which contending writers tried to claim each transition.

## Audit log invariants

The contract:

1. **Append-only.** No service emits an UPDATE or DELETE against `audit_logs`. Reviewers can grep the codebase for `auditRepo.update` and `auditRepo.delete` to verify.
2. **Atomic with the mutation it describes.** Every `AuditService.record()` call either runs against a caller-provided `EntityManager` (so it joins the caller's transaction) or against the default repository (used only for stateless reads). If the mutation rolls back, the audit row rolls back too.
3. **Actor is nullable for system writes.** Handler-driven transitions set `actorId = 'system'`. UI-driven mutations would resolve a JWT subject and pass the email through. Today the controllers all pass `{ id: null, email: null }` since the API is open in dev.
4. **Before / after are full snapshots, not diffs.** The console renders both side-by-side. Computing a diff at read time keeps the writer side trivial and avoids the question of "what counts as a change" leaking into the storage format.

## Why a custom in-process bus

Node's built-in `EventEmitter` was the obvious alternative; we reject it for two reasons:

1. **Async handlers must be awaitable end-to-end.** `EventEmitter.emit()` ignores returned promises and silently swallows rejections — a footgun for an event-driven service.
2. **Shape compatibility with Pub/Sub.** The handler signature `(event: EventOfType<T>) => Promise<void>` mirrors the shape a real subscriber would have. Swapping `EventBus` for a Pub/Sub-backed adapter is one file.

The bus does NOT do delivery guarantees, retries, or DLQs. Those are deferred to the production swap. What it does do:

- Awaits every handler.
- Logs every publish + every failure via the structured logger.
- Throws an `AggregateError` if any handler rejects, so the publisher can decide what to do.

## NestJS module graph

```
AppModule
├── ConfigModule (global)
├── LoggerModule (pino, global)
├── TypeOrmModule.forRoot
├── AuthModule              ── exports AuthService
├── AuditModule             ── exports AuditService
├── EventsModule (global)   ── exports EventBus token, EventsService
├── VendorsModule           ── exports VendorsService
├── OrdersModule            ── exports OrdersService, registers OrdersHandlers
├── FulfillmentsModule      ── exports FulfillmentsService
└── HealthModule            ── /health (terminus: db ping + heap budget)
```

`EventsModule` is marked `@Global()` because the bus is a process-singleton and basically everyone needs it; making it global removes the import boilerplate from every consumer.

`OrdersHandlers` is registered as a provider in `OrdersModule` and implements `OnModuleInit` to subscribe to the bus. The handlers themselves are private methods, dispatched from anonymous functions registered with `bus.on('...', …)`. There's nothing magical about that file — it could be split into per-event handler classes once it grows past three handlers.

## Console: edge-safe Auth.js split

The pattern that survives every Next.js auth refactor:

- `src/auth.config.ts` — **edge-safe**. The matcher, callbacks, and pages config. Loaded by middleware. Contains zero Node-only imports.
- `src/lib/auth.ts` — **Node-only**. Imports `auth.config`, plus the Credentials provider, plus the eventual Prisma/Drizzle adapter when you wire one up. Exports `auth()`, `signIn()`, `signOut()`, `handlers`.
- `src/middleware.ts` — imports `auth.config` only. Calls `NextAuth(authConfig)` and re-exports the returned `auth` as `middleware`.
- `src/app/api/auth/[...nextauth]/route.ts` — imports `handlers` from `src/lib/auth.ts` and re-exports `GET`, `POST`.

Result: the middleware bundle is Edge-runtime-clean, and the Node-only auth pieces only get bundled into routes that actually run on Node.

## Deployment topology (sketch)

What "ship this" would look like in production:

```
                   ┌────────────────────┐
                   │ Cloud Load Balancer│
                   └─────────┬──────────┘
                             │
        ┌────────────────────┼──────────────────────┐
        │                    │                      │
        ▼                    ▼                      ▼
┌──────────────┐   ┌──────────────────┐   ┌──────────────────┐
│   Console    │   │   API replica 1  │   │   API replica 2  │
│  (Next.js,   │   │  (NestJS,        │   │  (NestJS,        │
│   Vercel /   │   │   Cloud Run)     │   │   Cloud Run)     │
│   Cloud Run) │   └────────┬─────────┘   └────────┬─────────┘
└──────────────┘            │                      │
                            │  emit(event)         │
                            ▼                      ▼
                  ┌─────────────────────────────────────┐
                  │            GCP Pub/Sub              │
                  │  topics: order.events, fulfillment  │
                  └────┬─────────────────────────┬──────┘
                       │ subscriber              │
                       ▼                         ▼
                  ┌────────────┐           ┌────────────┐
                  │  Handler   │           │  Handler   │
                  │  worker 1  │           │  worker 2  │
                  └────────────┘           └────────────┘
                              │
                              ▼
                      ┌────────────────┐
                      │  Cloud SQL     │
                      │  (Postgres 16) │
                      └────────────────┘
```

The bits that change vs. local:

- `EventBus` swaps for a `PubSubBus` that publishes via `@google-cloud/pubsub` and subscribes via a pull subscription per handler.
- The handler workers can be the same NestJS image; they just don't bind to HTTP and instead start the subscriber loop in `main.ts`.
- The console adds a server-side runtime config for Auth.js secrets that come from Secret Manager rather than the env.
- The migrations run as a pre-deploy step (Cloud Build or a one-shot Cloud Run Job).

The repo is structured so this swap is a question of provider files, not a rewrite.

## What's intentionally out of scope

- **Outbox / transactional event publishing.** The in-process bus publishes synchronously inside the producing transaction, which is correct for the demo. The production swap to Pub/Sub would either accept at-least-once delivery from the existing pattern, or add an outbox table.
- **Distributed tracing.** Pino's structured logs include the request id and the event id; adding OpenTelemetry spans is one wrap of the bus.
- **DLQ / retry policies.** Handlers throw on failure today; the publisher sees the error and (today) rethrows. Real DLQ + retry-with-backoff lives in the Pub/Sub config.
- **Streaming UI.** The console renders the event timeline server-side at request time. SSE / WebSockets would matter only for high-throughput operators staring at the page.
