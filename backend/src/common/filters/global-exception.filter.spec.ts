import { jest } from '@jest/globals';
import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    jsonMock = jest.fn();
    statusMock = jest.fn().mockReturnValue({ json: jsonMock });

    const mockResponse = {
      status: statusMock,
    };

    mockHost = {
      switchToHttp: () => ({
        getResponse: () => mockResponse,
        getRequest: () => ({}),
      }),
    } as unknown as ArgumentsHost;
  });

  it('should pass through HttpException with statusCode, message, and error', () => {
    const exception = new HttpException('Bad input provided', HttpStatus.BAD_REQUEST);

    filter.catch(exception, mockHost);

    expect(statusMock).toHaveBeenCalledWith(400);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'Bad input provided',
      error: 'HttpException',
    });
  });

  it('should map Prisma P2002 error to 409 Conflict with generic message', () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`tokenHash`)',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
      },
    );

    filter.catch(prismaError, mockHost);

    expect(statusMock).toHaveBeenCalledWith(409);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 409,
      message: 'Resource already exists',
      error: 'Conflict',
    });
  });

  it('should map Prisma P2025 error to 404 Not Found with generic message', () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'An operation failed because it depends on one or more records that were required but not found',
      {
        code: 'P2025',
        clientVersion: '7.10.1',
      },
    );

    filter.catch(prismaError, mockHost);

    expect(statusMock).toHaveBeenCalledWith(404);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'Resource not found',
      error: 'Not Found',
    });
  });

  it('should map unhandled generic errors to 500 without leaking details or stack', () => {
    const secretError = new Error('DATABASE SYNTAX ERROR: SELECT * FROM secret_table WHERE leak = 1');

    filter.catch(secretError, mockHost);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Internal server error',
      error: 'Internal Server Error',
    });
  });
  it('should return exposed body-parser 4xx errors with their status instead of 500', () => {
    const exception = Object.assign(new Error('unsupported charset "UTF-7"'), {
      status: 415,
      statusCode: 415,
      expose: true,
      type: 'charset.unsupported',
    });

    filter.catch(exception, mockHost);

    expect(statusMock).toHaveBeenCalledWith(415);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 415,
      message: 'Unsupported Media Type',
      error: 'Unsupported Media Type',
    });
  });

  it('should not trust a 4xx status on errors that are not marked exposable', () => {
    const exception = Object.assign(new Error('internal'), { status: 404 });

    filter.catch(exception, mockHost);

    expect(statusMock).toHaveBeenCalledWith(500);
  });

  it('should forward structured code, total, and teamTarget from HttpException payloads', () => {
    const exception = new HttpException(
      {
        code: 'SPLIT_MISMATCH',
        total: 40,
        teamTarget: 48,
        message: 'Split sum must equal team target',
        error: 'Bad Request',
      },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockHost);

    expect(statusMock).toHaveBeenCalledWith(400);
    expect(jsonMock).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'Split sum must equal team target',
      error: 'Bad Request',
      code: 'SPLIT_MISMATCH',
      total: 40,
      teamTarget: 48,
    });
  });
});
