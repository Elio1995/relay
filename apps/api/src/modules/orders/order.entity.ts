import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { ORDER_STATUS, type OrderStatusValue } from '../../common/constants';

import { OrderItem } from './order-item.entity';

@Entity({ name: 'orders' })
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'customer_email', type: 'varchar', length: 320 })
  customerEmail!: string;

  @Column({ name: 'total_cents', type: 'integer' })
  totalCents!: number;

  @Index()
  @Column({
    type: 'varchar',
    length: 32,
    enum: ORDER_STATUS,
    default: 'received',
  })
  status!: OrderStatusValue;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(
    () => OrderItem,
    (item) => item.order,
    { cascade: ['insert'] },
  )
  items?: OrderItem[];
}
