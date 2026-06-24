import type { FactoryProvider } from '@nestjs/common';
import { EventBus } from '@relay/events';
import { Logger as PinoLogger } from 'nestjs-pino';

export const EVENT_BUS = Symbol('EVENT_BUS');

/**
 * Single-instance EventBus, wired into Nest's DI graph and given a Pino-backed
 * logger. Anyone who needs to publish or subscribe injects this token.
 *
 * In production this provider would be swapped for one that returns a
 * Pub/Sub-backed adapter implementing the same `publish(event)` signature.
 */
export const EventBusProvider: FactoryProvider<EventBus> = {
  provide: EVENT_BUS,
  inject: [PinoLogger],
  useFactory: (logger: PinoLogger) =>
    new EventBus({
      info: (msg, meta) => logger.log(meta ?? {}, msg),
      warn: (msg, meta) => logger.warn(meta ?? {}, msg),
      error: (msg, meta) => logger.error(meta ?? {}, msg),
    }),
};
