import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import {
  USER_ID_MAX_LENGTH,
  USER_ID_REGEX,
} from '../validation/user-id.constant';

/**
 * Validates user ID route parameters (supports both CUIDs and seeded IDs like 'usr-cairo-broker-1').
 */
@Injectable()
export class ParseUserIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      !value ||
      typeof value !== 'string' ||
      value.length > USER_ID_MAX_LENGTH ||
      !USER_ID_REGEX.test(value)
    ) {
      throw new BadRequestException(
        `Invalid user ID format: '${value}' must contain only alphanumeric characters, hyphens, or underscores`,
      );
    }
    return value;
  }
}
