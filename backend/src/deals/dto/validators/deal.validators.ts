import { registerDecorator, ValidationOptions } from 'class-validator';

export function IsValidSignedAt(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidSignedAt',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (value === undefined || value === null) {
            return false;
          }
          if (typeof value !== 'string' && !(value instanceof Date)) {
            return false;
          }
          const d = new Date(value);
          if (isNaN(d.getTime())) {
            return false;
          }
          const now = Date.now();
          const sixtyDaysPast = now - 60 * 24 * 60 * 60 * 1000;
          const fiveMinutesFuture = now + 5 * 60 * 1000;
          return d.getTime() >= sixtyDaysPast && d.getTime() <= fiveMinutesFuture;
        },
        defaultMessage() {
          return 'signedAt must be between 60 days in the past and 5 minutes in the future';
        },
      },
    });
  };
}
