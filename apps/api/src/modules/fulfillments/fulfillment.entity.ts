import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { FULFILLMENT_STATUS, type FulfillmentStatusValue } from '../../common/constants';
import { Order } from '../orders/order.entity';
import { Vendor } from '../vendors/vendor.entity';

@Entity({ name: 'fulfillments' })
@Index(['orderId', 'vendorId'], { unique: true })
export class Fulfillment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order?: Order;

  @Column({ name: 'vendor_id', type: 'uuid' })
  vendorId!: string;

  @ManyToOne(() => Vendor)
  @JoinColumn({ name: 'vendor_id' })
  vendor?: Vendor;

  @Index()
  @Column({
    type: 'varchar',
    length: 32,
    enum: FULFILLMENT_STATUS,
    default: 'pending',
  })
  status!: FulfillmentStatusValue;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
