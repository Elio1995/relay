import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial schema for Relay.
 *
 * Tables:
 *   - vendors          marketplace vendors (sellers)
 *   - orders           customer orders
 *   - order_items      line items, each tied to one vendor
 *   - fulfillments     vendor-scoped fulfillment per order
 *   - order_events     append-only event log, idempotency_key UNIQUE
 *   - audit_logs       append-only audit trail (before/after jsonb)
 *
 * Naming convention: snake_case table + column names with TypeORM mappings.
 */
export class Init1716595200000 implements MigrationInterface {
  name = 'Init1716595200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');

    await queryRunner.query(`
      CREATE TABLE "vendors" (
        "id"         uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name"       varchar(200) NOT NULL,
        "slug"       varchar(200) NOT NULL,
        "active"     boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "vendors_slug_uniq" ON "vendors" ("slug")');

    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id"             uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "customer_email" varchar(320) NOT NULL,
        "total_cents"    integer NOT NULL,
        "status"         varchar(32) NOT NULL DEFAULT 'received',
        "created_at"     timestamptz NOT NULL DEFAULT now(),
        "updated_at"     timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "orders_customer_email_idx" ON "orders" ("customer_email")',
    );
    await queryRunner.query('CREATE INDEX "orders_status_idx" ON "orders" ("status")');

    await queryRunner.query(`
      CREATE TABLE "order_items" (
        "id"          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "order_id"    uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "vendor_id"   uuid NOT NULL REFERENCES "vendors"("id"),
        "sku"         varchar(64) NOT NULL,
        "qty"         integer NOT NULL,
        "price_cents" integer NOT NULL
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "order_items_order_vendor_idx" ON "order_items" ("order_id", "vendor_id")',
    );

    await queryRunner.query(`
      CREATE TABLE "fulfillments" (
        "id"         uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "order_id"   uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "vendor_id"  uuid NOT NULL REFERENCES "vendors"("id"),
        "status"     varchar(32) NOT NULL DEFAULT 'pending',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "fulfillments_order_vendor_uniq" ON "fulfillments" ("order_id", "vendor_id")',
    );
    await queryRunner.query(
      'CREATE INDEX "fulfillments_status_idx" ON "fulfillments" ("status")',
    );

    await queryRunner.query(`
      CREATE TABLE "order_events" (
        "id"              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "order_id"        uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "type"            varchar(64) NOT NULL,
        "payload"         jsonb NOT NULL,
        "occurred_at"     timestamptz NOT NULL,
        "idempotency_key" varchar(200) NOT NULL
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "order_events_order_id_idx" ON "order_events" ("order_id")',
    );
    await queryRunner.query('CREATE INDEX "order_events_type_idx" ON "order_events" ("type")');
    await queryRunner.query(
      'CREATE UNIQUE INDEX "order_events_idempotency_key_uniq" ON "order_events" ("idempotency_key")',
    );

    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id"          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "actor_id"    varchar(64),
        "actor_email" varchar(320),
        "action"      varchar(64) NOT NULL,
        "entity_type" varchar(32) NOT NULL,
        "entity_id"   uuid NOT NULL,
        "before"      jsonb,
        "after"       jsonb,
        "occurred_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" ("entity_type", "entity_id")',
    );
    await queryRunner.query(
      'CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs" ("occurred_at")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "audit_logs"');
    await queryRunner.query('DROP TABLE IF EXISTS "order_events"');
    await queryRunner.query('DROP TABLE IF EXISTS "fulfillments"');
    await queryRunner.query('DROP TABLE IF EXISTS "order_items"');
    await queryRunner.query('DROP TABLE IF EXISTS "orders"');
    await queryRunner.query('DROP TABLE IF EXISTS "vendors"');
  }
}
