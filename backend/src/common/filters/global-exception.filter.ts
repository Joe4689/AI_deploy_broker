import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

function sendError(
  response: Response,
  statusCode: number,
  message: unknown,
  error: string,
) {
  return response.status(statusCode).json({ statusCode, message, error });
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      let message: any = exception.message;
      let error: string = exception.name;

      if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, any>;
        if (resObj.message !== undefined) {
          message = resObj.message;
        }
        if (resObj.error !== undefined) {
          error = resObj.error;
        }
        const extras: Record<string, unknown> = {};
        if (typeof resObj.code === 'string') {
          extras.code = resObj.code;
        }
        if (typeof resObj.runId === 'string') {
          extras.runId = resObj.runId;
        }
        if (typeof resObj.total === 'number') {
          extras.total = resObj.total;
        }
        if (typeof resObj.teamTarget === 'number') {
          extras.teamTarget = resObj.teamTarget;
        }
        if (Object.keys(extras).length > 0) {
          return response
            .status(status)
            .json({ statusCode: status, message, error, ...extras });
        }
      }

      return sendError(response, status, message, error);
    }

    const anyEx = exception as Record<string, unknown> | null;
    if (
      anyEx?.status === 413 ||
      anyEx?.statusCode === 413 ||
      anyEx?.type === 'entity.too.large'
    ) {
      return sendError(
        response,
        HttpStatus.PAYLOAD_TOO_LARGE,
        'Payload too large',
        'Payload Too Large',
      );
    }

    // Other client errors raised by body-parser (e.g. 415 unsupported charset) are not
    // HttpExceptions; return their 4xx status with a generic message instead of a 500
    const clientStatus = Number(anyEx?.status ?? anyEx?.statusCode);
    if (anyEx?.expose === true && clientStatus >= 400 && clientStatus < 500) {
      const reason = STATUS_CODES[clientStatus] ?? 'Bad Request';
      return sendError(response, clientStatus, reason, reason);
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      this.logger.error(
        `Prisma error [${exception.code}]: ${exception.message}`,
        exception.stack,
      );
      if (exception.code === 'P2002') {
        return sendError(
          response,
          HttpStatus.CONFLICT,
          'Resource already exists',
          'Conflict',
        );
      }
      if (exception.code === 'P2025') {
        return sendError(
          response,
          HttpStatus.NOT_FOUND,
          'Resource not found',
          'Not Found',
        );
      }
    }

    // Anything else: logged server-side and returned as generic 500 without stack/SQL details
    this.logger.error(
      'Unhandled exception:',
      exception instanceof Error ? exception.stack : exception,
    );

    return sendError(
      response,
      HttpStatus.INTERNAL_SERVER_ERROR,
      'Internal server error',
      'Internal Server Error',
    );
  }
}
