/* eslint-disable no-control-regex */
import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

export const CONTROL_CHARS_STRICT_REGEX = /[\x00-\x1F\x7F]/;
export const CONTROL_CHARS_MULTILINE_REGEX =
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

export interface NoControlCharactersOptions {
  allowNewlines?: boolean;
}

export function isNoControlCharacters(
  value: unknown,
  options?: NoControlCharactersOptions,
): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const regex = options?.allowNewlines
    ? CONTROL_CHARS_MULTILINE_REGEX
    : CONTROL_CHARS_STRICT_REGEX;
  return !regex.test(value);
}

export function NoControlCharacters(
  options?: NoControlCharactersOptions,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'noControlCharacters',
      target: object.constructor,
      propertyName: propertyName,
      options: {
        message: `${propertyName} must not contain control characters`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, _args?: ValidationArguments) {
          if (value === undefined || value === null) {
            return true;
          }
          if (Array.isArray(value)) {
            return value.every((item) =>
              typeof item === 'string'
                ? isNoControlCharacters(item, options)
                : false,
            );
          }
          return isNoControlCharacters(value, options);
        },
      },
    });
  };
}
