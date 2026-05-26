/**
 * Wire-level DTOs the console (and any other client) uses to talk to the API.
 *
 * These are NOT runtime-validated here — that's class-validator's job inside
 * the NestJS DTO classes. These types just give the console a typed contract
 * for what to send and what to expect back.
 */

import type { Fulfillment, Order, OrderEventRecord, Vendor } from './entities';

export interface CreateOrderItemDto {
  vendorId: string;
  sku: string;
  qty: number;
  priceCents: number;
}

export interface CreateOrderDto {
  customerEmail: string;
  items: CreateOrderItemDto[];
}

export interface CreateVendorDto {
  name: string;
  slug: string;
  active?: boolean;
}

export interface OrderListResponse {
  orders: Order[];
  total: number;
}

export interface OrderDetailResponse {
  order: Order;
  fulfillments: Fulfillment[];
  events: OrderEventRecord[];
}

export interface VendorListResponse {
  vendors: Vendor[];
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  uptime: number;
  checks: {
    database: 'ok' | 'fail';
    memory: 'ok' | 'fail';
  };
}
