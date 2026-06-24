# Relay

> An order coordination service for a fictional multi-vendor marketplace. A NestJS 11 backend receives orders, splits them into vendor-scoped fulfillments, emits an event stream as state transitions occur, and writes an immutable audit log. A Next.js 15 admin console reads it all back. Designed to look like a slice of a real production system you could lift, replace the in-process bus with GCP Pub/Sub, and ship.

This repo exists as a deliberate, production-shape demonstration of how I build event-driven backends: typed end-to-end, idempotent, audited, observable, and CI-ready.

---

## Screenshots

![Orders dashboard](screenshots/01-orders.png)

![Order detail with event timeline](screenshots/02-order-detail.png)

![Audit log](screenshots/03-audit.png)

![Swagger API docs](screenshots/04-swagger.png)

---

## Table of contents

- [Screenshots](#screenshots)
- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Tech stack and why](#tech-stack-and-why)
- [Prerequisites](#prerequisites)
- [Local setup](#local-setup)
- [Running the API + console](#running-the-api--console)
- [Scripts](#scripts)
- [API docs (Swagger)](#api-docs-swagger)
- [Event catalogue](#event-catalogue)
- [Audit log format](#audit-log-format)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [What's intentionally out of scope](#whats-intentionally-out-of-scope)
- [License](#license)

---

## What it does

Relay solves one problem: a customer drops a single order into a marketplace, but the items in that order belong to multiple sellers ("vendors"). Each vendor has to be notified, each item has to be tracked independently, and the customer-facing order shouldn't be marked complete until every vendor has shipped.

Concretely, when this lands in the API:

```http
POST /orders
Content-Type: application/json

{
  "customerEmail": "alice@example.com",
  "items": [
    { "vendorId": "<atlas-apparel-uuid>", "sku": "TSHIRT-BLACK-M", "qty": 2, "priceCents": 2500 },
    { "vendorId": "<beacon-books-uuid>",  "sku": "BOOK-DDD",       "qty": 1, "priceCents": 3500 }
  ]
}
```

Relay:

1. Persists the order with status `received` and emits `order.received`.
2. The splitter handler picks up `order.received`, walks the items, and creates one `Fulfillment` per unique `vendorId`. For each fulfillment it emits `fulfillment.created`.
3. The dispatcher handler picks up each `fulfillment.created` and (mocks a vendor webhook by) transitioning the fulfillment to `shipped`, then emits `fulfillment.dispatched`.
4. The completer handler picks up `fulfillment.dispatched` and — only if every fulfillment for the order is shipped — transitions the order to `completed` and emits `order.completed`.

Every step is idempotent. Every transition writes an `AuditLog` row with the before/after snapshot. The console renders the full timeline.

The corresponding view in the console:

| Field          | Value                                  |
| -------------- | -------------------------------------- |
| Order id       | `5b3e...`                              |
| Customer       | alice@example.com                      |
| Total          | $85.00                                 |
| Status         | `completed`                            |
| Timeline       | `order.received` → `order.split` → `fulfillment.created` ×2 → `fulfillment.dispatched` ×2 → `order.dispatched` → `order.completed` |
| Fulfillments   | Atlas Apparel (delivered), Beacon Books (delivered) |

---

## How it works

```
        POST /orders                  emit order.received
Console ──────────▶ OrdersController ─────────────────────┐
                          │                                │
                          │ persist Order + items          │
                          │ (in transaction)               │
                          ▼                                ▼
                    ┌──────────┐                   ┌─────────────┐
                    │ Postgres │                   │ EventsService│
                    │ orders   │                   │   .emit()    │
                    │ items    │                   │              │
                    │ events   │ ◀─ idempotency_key UNIQUE
                    │ audit    │
                    └──────────┘
                                                          │
                                                          ▼
                                                   ┌─────────────┐
                                                   │  EventBus   │
                                                   │ (in-process)│
                                                   └──────┬──────┘
                                                          │ pub/sub fan-out
                  ┌───────────────────────────────────────┼──────────────────────────┐
                  ▼                                       ▼                          ▼
        OrdersHandlers                          OrdersHandlers              OrdersHandlers
        .onOrderReceived()                      .onFulfillmentCreated()     .onFulfillmentDispatched()
        - check idempotency                     - check idempotency         - check idempotency
        - split into fulfillments               - mock-ship                 - if all shipped:
        - emit fulfillment.created ×N           - emit fulfillment.dispatched   transition completed
```

The interesting parts:

- **Event-driven, not request-chained.** The HTTP request returns as soon as the order row is committed. The split / dispatch / complete chain runs over the bus and is observable via the event log.
- **Idempotent at three layers.** Each handler checks `OrderEvent` for the derived `idempotencyKey` before doing work; the column has a UNIQUE constraint as the last-line backstop; and `EventsService.emit()` is itself a no-op when the same key has already been emitted.
- **Audited at the source.** Every state-changing service writes an `AuditLog` row inside the same transaction as the mutation. If the transaction rolls back, the audit row rolls back with it — the log never lies.
- **Edge-safe auth in the console.** `auth.config.ts` carries the matcher and the Edge-safe pieces; the full Auth.js setup with credentials lives in `lib/auth.ts`. Middleware never imports the latter, so the Edge bundle stays small and Node-free.
- **Pluggable bus.** `@relay/events` exports an `EventBus` that's a Node-only in-process implementation today. The handler signatures match the shape you'd write against `@google-cloud/pubsub` so the swap is one provider file's worth of work.

Full design rationale in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

---

## Tech stack and why

| Layer            | Choice                                    | Reasoning                                                                                  |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| API framework    | NestJS 11                                 | Modules, DI, decorators give you structure without ceremony; Swagger + class-validator integrate cleanly |
| Frontend         | Next.js 15 (App Router, RSC)              | Server-first; co-located data fetching; the natural pair for a TypeScript backend          |
| Language         | TypeScript strict, `noUncheckedIndexedAccess` | Catches index-out-of-bounds and null bugs at compile time, not runtime                |
| Database         | PostgreSQL 16 + TypeORM 0.3               | jsonb for event payloads + before/after snapshots; UNIQUE constraint on idempotency keys   |
| Validation       | class-validator + class-transformer       | DTO shape, DTO validation, and OpenAPI schema all derive from the same class                |
| Logging          | Pino (`nestjs-pino`)                      | Structured JSON in prod; pretty-printed in dev; redacts auth headers automatically         |
| Docs             | `@nestjs/swagger`                         | Schemas come from the same decorators that drive validation — one source of truth          |
| Health           | `@nestjs/terminus`                        | DB ping + heap budget, mounted at `/health`                                                |
| Auth (console)   | NextAuth v5 (Auth.js) — Credentials + JWT | Drop-in, swappable to GitHub/Google in one line; stateless on the hot path; edge-safe split |
| UI               | Tailwind v4 + shadcn/ui (New York, Zinc)  | Owned components rather than a wrapped library; copyable + modifiable                      |
| Tests            | Vitest                                    | ESM-native, jest-compatible API; runs in CI in <10s                                        |
| Lint/format      | Biome                                     | One binary, one config — replaces eslint + prettier + import sorters                       |
| Package manager  | pnpm + workspaces                         | Strict, fast, disk-efficient; first-class monorepo support                                 |
| Containers       | Docker Compose for Postgres               | Reproducible local dev; same Postgres image as production                                  |
| CI               | GitHub Actions                            | Lint → typecheck → test → build on every PR; fails fast                                    |

---

## Prerequisites

- **Node.js 20.11+** (`node --version`)
- **pnpm 9+** — install with `corepack enable && corepack prepare pnpm@9.15.2 --activate`
- **Docker Desktop** running (for the local Postgres) — or any Postgres 16+ if you prefer your own
- No API keys. No third-party accounts.

---

## Local setup

End-to-end, from a fresh clone:

```bash
# 1. Install dependencies (also generates pnpm-lock.yaml — commit it after).
pnpm install

# 2. Configure environment for both apps.
cp apps/api/.env.example       apps/api/.env
cp apps/console/.env.example   apps/console/.env.local

# 3. Start Postgres.
pnpm db:up

# 4. Create the database schema.
pnpm db:migrate

# 5. (Optional) Seed three vendors + five orders in various states so the
#    console has something to render the first time you open it.
pnpm db:seed
```

You now have a database, three vendors (`atlas-apparel`, `beacon-books`, `cedar-goods`), and five orders covering every status the console renders specially.

---

## Running the API + console

In one terminal:

```bash
pnpm dev:api
```

The API boots on <http://localhost:4000>. Swagger lives at <http://localhost:4000/docs>. Health at <http://localhost:4000/health>.

In another terminal:

```bash
pnpm dev:console
```

The console boots on <http://localhost:3000>. Sign in with any email (any password works; the credentials provider is open in dev). Add your email to `ADMIN_EMAILS` in `apps/console/.env.local` if you want the `admin` role rather than `viewer`.

Browse:

- `/orders` — table of orders with status, total, customer, age
- `/orders/[id]` — detail view: items, fulfillments, **event timeline**, audit-log links
- `/vendors` — vendor list
- `/audit` — searchable audit log (filter by `?entityType=order` etc.)

Want to see the event chain in action? In Swagger, `POST /orders` with the example body. Refresh the order detail page — you'll see the full timeline within a second.

---

## Scripts

Run from the repo root:

| Command            | Purpose                                                |
| ------------------ | ------------------------------------------------------ |
| `pnpm dev`         | Run API + console in parallel                          |
| `pnpm dev:api`     | Just the NestJS API                                    |
| `pnpm dev:console` | Just the Next.js console                               |
| `pnpm build`       | Build every workspace package                          |
| `pnpm test`        | Vitest in every workspace                              |
| `pnpm typecheck`   | `tsc --noEmit` in every workspace                      |
| `pnpm lint`        | Biome check (lint + format + import order)             |
| `pnpm lint:fix`    | Biome auto-fix                                         |
| `pnpm db:up`       | `docker compose up -d db` — start Postgres             |
| `pnpm db:down`     | Stop Postgres                                          |
| `pnpm db:migrate`  | Run pending TypeORM migrations against the local DB    |
| `pnpm db:seed`     | Seed three vendors + five orders                       |

Package-scoped:

| Command                                              | Purpose                            |
| ---------------------------------------------------- | ---------------------------------- |
| `pnpm --filter @relay/api db:migrate:revert`         | Revert the last migration          |
| `pnpm --filter @relay/api db:migrate:gen src/migrations/Whatever` | Generate a migration from entity diffs |
| `pnpm --filter @relay/api db:seed --reset`           | Wipe orders + reseed               |

---

## API docs (Swagger)

Browseable interactive docs at <http://localhost:4000/docs>. Every endpoint is annotated with summaries, request/response schemas (derived from the DTO classes), and the tag groupings (`orders`, `vendors`, `fulfillments`, `events`, `audit`, `health`).

Highlights:

- `POST /orders` — create an order
- `GET  /orders` — list (newest first, capped at 100)
- `GET  /orders/:id` — detail (order + items + fulfillments + event timeline)
- `GET  /orders/:orderId/events` — just the event log
- `GET  /vendors` / `POST /vendors`
- `GET  /fulfillments/:id`
- `GET  /audit?limit=&offset=&entityType=`
- `GET  /health`

---

## Event catalogue

Every event in Relay is a discriminated-union member of `RelayEvent`, defined once in `packages/types/src/events.ts` and consumed by the bus, the handlers, the audit log, and the console.

| Event type                | Emitted by                              | Handled by                              | Idempotency key                                   |
| ------------------------- | --------------------------------------- | --------------------------------------- | ------------------------------------------------- |
| `order.received`          | `OrdersService.create()`                | `OrdersHandlers.onOrderReceived()`      | `order.received:<orderId>`                        |
| `order.split`             | `OrdersHandlers.onOrderReceived()`      | (logged only — no further handler)      | `order.split:<orderId>`                           |
| `fulfillment.created`     | `OrdersHandlers.onOrderReceived()`      | `OrdersHandlers.onFulfillmentCreated()` | `fulfillment.created:<orderId>:<vendorId>`        |
| `fulfillment.dispatched`  | `OrdersHandlers.onFulfillmentCreated()` | `OrdersHandlers.onFulfillmentDispatched()` | `fulfillment.dispatched:<orderId>:<fulfillmentId>` |
| `order.dispatched`        | `OrdersHandlers.onFulfillmentDispatched()` | (logged only)                        | `order.dispatched:<orderId>`                      |
| `order.completed`         | `OrdersHandlers.onFulfillmentDispatched()` | (logged only)                        | `order.completed:<orderId>`                       |
| `order.failed`            | `OrdersHandlers.onOrderReceived()` (error path) | (logged only)                    | `order.failed:<orderId>`                          |
| `fulfillment.delivered`   | (out of scope for the demo loop)        | —                                       | `fulfillment.delivered:<orderId>:<fulfillmentId>` |

Adding a new event type:

1. Add the literal to `EVENT_TYPES` in `packages/types/src/events.ts`.
2. Add an envelope type to the `RelayEvent` discriminated union.
3. (Optional) register a handler in `OrdersHandlers.onModuleInit()`.
4. The bus and the audit pipeline pick it up automatically.

---

## Audit log format

Every state change writes one row into `audit_logs`. Shape:

```ts
interface AuditLogEntry {
  id: string;
  actorId: string | null;       // 'system' for handler-driven changes
  actorEmail: string | null;
  action:
    | 'order.create'
    | 'order.status.transition'
    | 'fulfillment.create'
    | 'fulfillment.status.transition'
    | 'vendor.create'
    | 'event.emit';
  entityType: 'order' | 'fulfillment' | 'vendor' | 'event';
  entityId: string;
  before: Record<string, unknown> | null;  // null for creates
  after:  Record<string, unknown> | null;  // null for deletes (none today)
  occurredAt: string;  // ISO-8601
}
```

Invariants:

- The table is append-only. No service writes UPDATE or DELETE.
- Every audit row is inserted inside the same transaction as the mutation it describes — rollbacks are atomic with the original change.
- `actorId === 'system'` distinguishes handler-driven transitions from user-driven ones.
- For event emissions, `before` is `null` and `after` carries the event payload + type + idempotency key.

---

## Project structure

```
relay/
├── apps/
│   ├── api/                       # NestJS 11 service
│   │   ├── src/
│   │   │   ├── common/            # filters, cross-cutting constants
│   │   │   ├── migrations/        # TypeORM migrations
│   │   │   ├── modules/
│   │   │   │   ├── audit/         # AuditLog entity + service + controller
│   │   │   │   ├── auth/          # actor resolution seam
│   │   │   │   ├── events/        # OrderEvent + EventBusProvider + EventsService
│   │   │   │   ├── fulfillments/  # Fulfillment entity + state-machine logic
│   │   │   │   ├── health/        # /health (db ping + heap budget)
│   │   │   │   ├── orders/        # Order + OrderItem + OrdersHandlers (the chain)
│   │   │   │   └── vendors/       # Vendor entity + CRUD
│   │   │   ├── app.module.ts
│   │   │   ├── data-source.ts     # one TypeORM config; reused by CLI + module
│   │   │   └── main.ts            # bootstrap, swagger, validation, CORS
│   │   ├── scripts/seed.ts        # `pnpm db:seed`
│   │   └── test/                  # Vitest unit tests
│   └── console/                   # Next.js 15 admin UI
│       └── src/
│           ├── app/
│           │   ├── orders/        # /orders + /orders/[id]
│           │   ├── vendors/
│           │   ├── audit/
│           │   ├── signin/        # credentials sign-in
│           │   └── api/auth/[...nextauth]/route.ts
│           ├── auth.config.ts     # edge-safe Auth.js config (middleware)
│           ├── lib/auth.ts        # full Auth.js config (Node-only)
│           ├── lib/api.ts         # typed API client (server-side fetches)
│           ├── middleware.ts      # gates everything except /api/auth
│           └── components/        # ui/ (shadcn) + nav + status badges
├── packages/
│   ├── events/                    # In-process EventBus + idempotency key derivation
│   └── types/                     # Shared TypeScript types (events, DTOs, entities)
├── biome.json
├── docker-compose.yml             # Postgres 16
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── ARCHITECTURE.md                # design rationale, deeper than this README
└── README.md
```

---

## Testing

```bash
pnpm test
```

Tests are intentionally focused on the load-bearing pieces:

- **`packages/events/src/event-bus.test.ts`** — the bus delivers; runs handlers in parallel; rejects via `AggregateError`; unsubscribe works.
- **`apps/api/test/events.service.test.ts`** — idempotency contract: re-emitting the same logical event hits the existing-row check, no second DB insert, no second bus publish.
- **`apps/api/test/orders.service.test.ts`** — total-cents math + the empty-items rejection in `OrdersService.create`.
- **`apps/api/test/create-order.dto.test.ts`** — DTO validation: rejects missing email, empty items, negative qty, malformed email.

The mock pattern in the EventsService test is reusable for anything that wraps a TypeORM repository — replace the `findOne` and `save` spies with the operations you need to assert on.

CI runs `lint → typecheck → test → build` on every push and PR.

---

## Troubleshooting

| Symptom                                                                | Cause                                                                        | Fix                                                                                                                |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Can't reach database server at localhost:5432`                        | Docker not running, or the `db` service hasn't booted                        | `docker compose ps` — `db` should be `running` and `healthy`; otherwise `pnpm db:up`                              |
| `unable to get image 'postgres:16-alpine'`                             | Docker daemon not running                                                    | Open Docker Desktop and wait for the menu-bar whale to go steady                                                  |
| `relation "orders" does not exist`                                     | Schema not migrated yet                                                      | `pnpm db:migrate`                                                                                                  |
| `duplicate key value violates unique constraint "order_events_idempotency_key_uniq"` | A retry of an event that's already been processed                            | Expected behaviour — this is the idempotency backstop. The handler should have already short-circuited; check that `wasProcessed` was called first |
| Console can't reach the API (`GET /orders → 500`)                      | API not running, or `RELAY_API_URL` misconfigured                            | Confirm `pnpm dev:api` is up; confirm `apps/console/.env.local` has `RELAY_API_URL=http://localhost:4000`         |
| Edge runtime error mentioning `next-auth` or DB                        | Middleware accidentally imports `src/lib/auth.ts`                            | Middleware must import only `src/auth.config.ts`. Never `@/lib/auth` from middleware                              |
| `pnpm install --frozen-lockfile` fails in CI on first push             | `pnpm-lock.yaml` not committed yet                                            | Run `pnpm install` locally, then `git add pnpm-lock.yaml && git commit -m "chore: add lockfile"`                  |
| `nest start` complains about missing reflect-metadata                  | TS path or build cache desynced                                              | `rm -rf apps/api/dist && pnpm --filter @relay/api dev`                                                            |
| Sign-in succeeds but `/orders` redirects to `/signin`                  | `AUTH_SECRET` is missing or changed between dev restarts                      | Set a stable `AUTH_SECRET` in `.env.local`; `openssl rand -base64 32` for a fresh one                              |

---

## What's intentionally out of scope

These would be the natural next slices, deliberately deferred so this repo stays focused:

- **Real Pub/Sub.** The in-process bus is intentionally a one-file swap away from GCP Pub/Sub. Wiring `@google-cloud/pubsub` and a real subscriber loop would be the production move.
- **Real auth providers.** Credentials with `ADMIN_EMAILS` is enough for the demo; the Auth.js adapter is already wired so swapping to GitHub / Google / Okta is a one-line provider change.
- **RBAC enforcement.** The role is set on the JWT but only the navbar reads it. Per-route policy enforcement (e.g. "only admins can retry a failed order") would live in a NestJS guard + a Next.js middleware check.
- **Webhooks to vendors.** The dispatcher just flips a status. A real implementation would POST to a vendor URL with retry + DLQ.
- **Retries with exponential backoff.** Today's handlers either succeed or fail. A real implementation would feed failures into a delayed-redeliver queue.
- **Multi-tenant data isolation.** Single-marketplace; would add a `Marketplace` model and a row-level security policy.
- **Mobile.** Pure web. A mobile UI would be a separate target in this monorepo if it ever lands.
- **Streaming the event timeline.** The detail page server-renders the timeline at request time. Sub-second sees no benefit from SSE; high-throughput operations would.

---

## License

MIT — see [`LICENSE`](./LICENSE) if you want to use this as a starting point for your own thing.
