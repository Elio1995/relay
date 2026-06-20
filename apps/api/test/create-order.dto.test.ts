import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { CreateOrderDto } from '../src/modules/orders/dto/create-order.dto';

/**
 * DTO validation tests.
 *
 * The DTO is the public contract — every order has to come through it before
 * the service layer ever runs. Catching schema drift here is the cheapest
 * possible test.
 */
describe('CreateOrderDto', () => {
  it('accepts a valid order', () => {
    const dto = plainToInstance(CreateOrderDto, {
      customerEmail: 'alice@example.com',
      items: [
        {
          vendorId: '11111111-1111-1111-1111-111111111111',
          sku: 'SKU-1',
          qty: 2,
          priceCents: 1500,
        },
      ],
    });
    const errors = validateSync(dto);
    expect(errors).toHaveLength(0);
  });

  it('rejects a missing customerEmail', () => {
    const dto = plainToInstance(CreateOrderDto, {
      items: [
        {
          vendorId: '11111111-1111-1111-1111-111111111111',
          sku: 'SKU-1',
          qty: 1,
          priceCents: 100,
        },
      ],
    });
    const errors = validateSync(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]?.property).toBe('customerEmail');
  });

  it('rejects an empty items array', () => {
    const dto = plainToInstance(CreateOrderDto, {
      customerEmail: 'alice@example.com',
      items: [],
    });
    const errors = validateSync(dto);
    expect(errors.some((e) => e.property === 'items')).toBe(true);
  });

  it('rejects negative quantity', () => {
    const dto = plainToInstance(CreateOrderDto, {
      customerEmail: 'alice@example.com',
      items: [
        {
          vendorId: '11111111-1111-1111-1111-111111111111',
          sku: 'SKU-1',
          qty: -1,
          priceCents: 100,
        },
      ],
    });
    const errors = validateSync(dto);
    const nested = errors.find((e) => e.property === 'items');
    // Nested validation surfaces a children array per-item.
    expect(nested?.children?.[0]?.children?.some((c) => c.property === 'qty')).toBe(true);
  });

  it('rejects an invalid email', () => {
    const dto = plainToInstance(CreateOrderDto, {
      customerEmail: 'not-an-email',
      items: [
        {
          vendorId: '11111111-1111-1111-1111-111111111111',
          sku: 'SKU-1',
          qty: 1,
          priceCents: 100,
        },
      ],
    });
    const errors = validateSync(dto);
    expect(errors.some((e) => e.property === 'customerEmail')).toBe(true);
  });
});
