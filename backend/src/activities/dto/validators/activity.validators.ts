import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import { ActivityDirection, ActivityType, CallOutcome } from '@prisma/client';
import { isNoControlCharacters } from '../../../common/validation/no-control-characters.decorator';

export function IsDirectionValid(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isDirectionValid',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (value === undefined || value === null) {
            return true;
          }
          const obj = args.object as { type?: unknown };
          if (value === ActivityDirection.INBOUND) {
            return obj.type === ActivityType.WHATSAPP;
          }
          return value === ActivityDirection.OUTBOUND;
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as { type?: unknown; direction?: unknown };
          if (
            obj.direction === ActivityDirection.INBOUND &&
            obj.type !== ActivityType.WHATSAPP
          ) {
            return 'direction INBOUND is only allowed for WHATSAPP activities';
          }
          return 'direction must be OUTBOUND or INBOUND';
        },
      },
    });
  };
}

export function IsCallOutcomeValid(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isCallOutcomeValid',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const obj = args.object as { type?: unknown };
          if (obj.type === ActivityType.CALL) {
            return (
              value !== undefined &&
              value !== null &&
              Object.values(CallOutcome).includes(value as CallOutcome)
            );
          }
          // Forbidden for all types other than CALL
          return value === undefined || value === null;
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as { type?: unknown };
          if (obj.type === ActivityType.CALL) {
            return 'callOutcome is required for CALL activities and must be a valid CallOutcome';
          }
          return 'callOutcome is only allowed for CALL activities';
        },
      },
    });
  };
}

export function IsDurationValid(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isDurationValid',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const obj = args.object as { type?: unknown };
          if (obj.type !== ActivityType.CALL) {
            return value === undefined || value === null;
          }
          if (value === undefined || value === null) {
            return true;
          }
          return (
            typeof value === 'number' &&
            Number.isInteger(value) &&
            value >= 0 &&
            value <= 14400
          );
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as { type?: unknown };
          if (obj.type !== ActivityType.CALL) {
            return 'durationSeconds is only allowed for CALL activities';
          }
          return 'durationSeconds must be an integer between 0 and 14400';
        },
      },
    });
  };
}

export function IsContentValid(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isContentValid',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const obj = args.object as {
            type?: unknown;
            direction?: unknown;
            readyTag?: unknown;
            noteTagId?: unknown;
          };
          const hasTag = Boolean(obj.readyTag ?? obj.noteTagId);
          const isRequired =
            (obj.type === ActivityType.NOTE && !hasTag) ||
            obj.direction === ActivityDirection.INBOUND;
          if (isRequired) {
            return (
              typeof value === 'string' &&
              value.trim().length > 0 &&
              value.length <= 2000 &&
              isNoControlCharacters(value, { allowNewlines: true })
            );
          }
          if (value === undefined || value === null) {
            return true;
          }
          return (
            typeof value === 'string' &&
            value.length <= 2000 &&
            isNoControlCharacters(value, { allowNewlines: true })
          );
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as { type?: unknown; direction?: unknown };
          if (obj.type === ActivityType.NOTE) {
            return 'content is required for NOTE activities without a tag (1-2000 characters, no control characters)';
          }
          if (obj.direction === ActivityDirection.INBOUND) {
            return 'content is required for INBOUND WHATSAPP activities (1-2000 characters, no control characters)';
          }
          return 'content must not exceed 2000 characters and contain no control characters';
        },
      },
    });
  };
}

export function IsOnlyForNotes(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isOnlyForNotes',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(_value: unknown, args: ValidationArguments) {
          return (args.object as { type?: unknown }).type === ActivityType.NOTE;
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} is only allowed for NOTE activities`;
        },
      },
    });
  };
}

export function IsValidOccurredAt(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidOccurredAt',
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
          const twoMinutesInFuture = now + 2 * 60 * 1000;
          const thirtyDaysInPast = now - 30 * 24 * 60 * 60 * 1000;
          return (
            d.getTime() <= twoMinutesInFuture && d.getTime() >= thirtyDaysInPast
          );
        },
        defaultMessage() {
          return 'occurredAt must not be more than 2 minutes in the future and not older than 30 days';
        },
      },
    });
  };
}
