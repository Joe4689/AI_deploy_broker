import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * Validates that a property is defined and serializes to UTF-8 JSON within maxBytes.
 * Allows null (which serializes to 'null', 4 bytes) and any JSON value, but rejects undefined.
 */
export function IsJsonWithinBytes(
  maxBytes: number,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isJsonWithinBytes',
      target: object.constructor,
      propertyName,
      constraints: [maxBytes],
      options: {
        message: `${propertyName} must be valid JSON and at most ${maxBytes} bytes serialized`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, _args?: ValidationArguments) {
          if (value === undefined) {
            return false;
          }
          if (typeof value === 'number' && !Number.isFinite(value)) {
            return false;
          }
          let serialized: string;
          try {
            serialized = JSON.stringify(value);
          } catch {
            return false;
          }
          if (typeof serialized !== 'string') {
            return false;
          }
          return Buffer.byteLength(serialized, 'utf8') <= maxBytes;
        },
      },
    });
  };
}
