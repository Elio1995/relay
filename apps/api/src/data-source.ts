import { DataSource, type DataSourceOptions } from 'typeorm';

import { AuditLog } from './modules/audit/audit-log.entity';
import { OrderEvent } from './modules/events/order-event.entity';
import { Fulfillment } from './modules/fulfillments/fulfillment.entity';
import { OrderItem } from './modules/orders/order-item.entity';
import { Order } from './modules/orders/order.entity';
import { Vendor } from './modules/vendors/vendor.entity';

/**
 * One source of truth for TypeORM configuration. The NestJS module imports
 * `typeOrmConfig` and the CLI scripts (migration:run, migration:generate)
 * import the named DataSource below.
 */
export const typeOrmConfig: DataSourceOptions = {
  type: 'postgres',
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  username: process.env.DATABASE_USER ?? 'relay',
  password: process.env.DATABASE_PASSWORD ?? 'relay',
  database: process.env.DATABASE_NAME ?? 'relay',
  entities: [Order, OrderItem, Vendor, Fulfillment, OrderEvent, AuditLog],
  migrations: ['src/migrations/*.ts', 'dist/migrations/*.js'],
  synchronize: process.env.DATABASE_SYNCHRONIZE === 'true',
  logging: process.env.DATABASE_LOGGING === 'true' ? 'all' : ['error', 'warn'],
};

export const AppDataSource = new DataSource(typeOrmConfig);
