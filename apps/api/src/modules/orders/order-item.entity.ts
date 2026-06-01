import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { Vendor } from '../vendors/vendor.entity';

import { Order } from './order.entity';

@Entity({ name: 'order_items' })
@Index(['orderId', 'vendorId'])
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(
    () => Order,
    (order) => order.items,
    { onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'order_id' })
  order?: Order;

  @Column({ name: 'vendor_id', type: 'uuid' })
  vendorId!: string;

  @ManyToOne(() => Vendor)
  @JoinColumn({ name: 'vendor_id' })
  vendor?: Vendor;

  @Column({ type: 'varchar', length: 64 })
  sku!: string;

  @Column({ type: 'integer' })
  qty!: number;

  @Column({ name: 'price_cents', type: 'integer' })
  priceCents!: number;
}
