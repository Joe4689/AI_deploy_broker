import {
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

export function IsValidScheduledAt(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidScheduledAt',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (value === undefined || value === null) {
            return true;
          }
          if (typeof value !== 'string') {
            return false;
          }
          const d = new Date(value);
          if (isNaN(d.getTime())) {
            return false;
          }
          const now = Date.now();
          const fiveMinutesPast = now - 5 * 60 * 1000;
          const ninetyDaysFuture = now + 90 * 24 * 60 * 60 * 1000;
          return d.getTime() >= fiveMinutesPast && d.getTime() <= ninetyDaysFuture;
        },
        defaultMessage() {
          return 'scheduledAt must be between 5 minutes in the past and 90 days in the future';
        },
      },
    });
  };
}
