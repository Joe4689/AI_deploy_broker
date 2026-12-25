import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Validates CUID format (supports CUID v1: 25 chars starting with 'c',
 * and CUID v2: 24-32 alphanumeric characters starting with a letter).
 */
export const CUID_REGEX = /^[a-z][a-z0-9]{23,31}$/i;

@Injectable()
export class ParseCuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!value || typeof value !== 'string' || !CUID_REGEX.test(value)) {
      throw new BadRequestException(
        `Invalid ID format: '${value}' is not a valid CUID`,
      );
    }
    return value;
  }
}
