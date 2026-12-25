import {
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

export function IsValidDueAt(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidDueAt',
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
          const oneMinutePast = now - 60 * 1000;
          const oneYearFuture = now + 365 * 24 * 60 * 60 * 1000;
          return d.getTime() > oneMinutePast && d.getTime() < oneYearFuture;
        },
        defaultMessage() {
          return 'dueAt must be greater than 1 minute in the past and less than 365 days in the future';
        },
      },
    });
  };
}
