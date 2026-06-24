import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Logger as PinoLogger } from 'nestjs-pino';

/**
 * Global exception filter — converts any unhandled error into a consistent
 * JSON envelope. The shape is intentionally minimal so the console can render
 * it without conditional logic.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const payload = isHttp
      ? (exception.getResponse() as Record<string, unknown> | string)
      : { message: 'Internal server error' };

    const body =
      typeof payload === 'string'
        ? { statusCode: status, message: payload }
        : { statusCode: status, ...payload };

    // Always log internal errors at error level; client errors are noisy enough
    // already without a 400 producing an error-level log on every bad payload.
    if (status >= 500) {
      this.logger.error(
        {
          err: exception instanceof Error ? exception : undefined,
          method: request.method,
          url: request.url,
        },
        'unhandled exception',
      );
    } else {
      this.logger.warn(
        {
          method: request.method,
          url: request.url,
          status,
        },
        'http exception',
      );
    }

    response.status(status).json({
      ...body,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
