import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

export function IsFutureDate(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isFutureDate',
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
          return d.getTime() > Date.now();
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a future date`;
        },
      },
    });
  };
}

export function IsValidDownPayment(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidDownPayment',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (typeof value !== 'number' || isNaN(value) || value < 0) {
            return false;
          }
          const obj = args.object as {
            totalPrice?: unknown;
            installmentYears?: unknown;
          };
          if (typeof obj.totalPrice === 'number' && value > obj.totalPrice) {
            return false;
          }
          if (
            obj.installmentYears === 0 &&
            typeof obj.totalPrice === 'number' &&
            value !== obj.totalPrice
          ) {
            return false;
          }
          return true;
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as {
            totalPrice?: unknown;
            installmentYears?: unknown;
          };
          if (typeof obj.totalPrice === 'number' && (args.value as number) > obj.totalPrice) {
            return 'downPaymentAmount must not exceed totalPrice';
          }
          if (obj.installmentYears === 0) {
            return 'When installmentYears is 0 (cash), downPaymentAmount must equal totalPrice';
          }
          return 'downPaymentAmount is invalid';
        },
      },
    });
  };
}

export function IsValidInstallmentYears(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidInstallmentYears',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (typeof value !== 'number' || !Number.isInteger(value)) {
            return false;
          }
          const obj = args.object as {
            totalPrice?: unknown;
            downPaymentAmount?: unknown;
          };
          if (
            value === 0 &&
            typeof obj.totalPrice === 'number' &&
            typeof obj.downPaymentAmount === 'number'
          ) {
            return obj.downPaymentAmount === obj.totalPrice;
          }
          return true;
        },
        defaultMessage() {
          return 'When installmentYears is 0 (cash), downPaymentAmount must equal totalPrice';
        },
      },
    });
  };
}

export function IsValidMaintenanceDeposit(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidMaintenanceDeposit',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (value === undefined || value === null) {
            return true;
          }
          if (typeof value !== 'number' || isNaN(value) || value < 0) {
            return false;
          }
          const obj = args.object as { totalPrice?: unknown };
          if (typeof obj.totalPrice === 'number' && value > obj.totalPrice) {
            return false;
          }
          return true;
        },
        defaultMessage() {
          return 'maintenanceDeposit must be >= 0 and <= totalPrice';
        },
      },
    });
  };
}
