import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ApiError } from '@kfe/shared';
import type { Response } from 'express';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'unprocessable',
  429: 'rate_limited',
};

/** Every error leaves the API as `{ code, message, details? }` (spec §15). */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const obj =
        typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      const error: ApiError = {
        code: typeof obj['code'] === 'string' ? obj['code'] : (CODE_BY_STATUS[status] ?? 'error'),
        message:
          typeof obj['message'] === 'string'
            ? obj['message']
            : typeof body === 'string'
              ? body
              : exception.message,
        ...(obj['details'] !== undefined ? { details: obj['details'] } : {}),
      };
      res.status(status).json(error);
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const error: ApiError = {
      code: 'internal',
      message: 'Something went wrong. Please try again.',
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(error);
  }
}
