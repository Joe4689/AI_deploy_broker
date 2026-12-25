import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  Max,
  Min,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import {
  MAX_ONE_ON_ONE_DURATION_MIN,
  MAX_ONE_ON_ONE_PLAN_DAYS,
  MIN_ONE_ON_ONE_DURATION_MIN,
} from '../one-on-ones.constants';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function IsFutureWithinDays(
  maxDays: number,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isFutureWithinDays',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be in the future and within ${maxDays} days`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, _args?: ValidationArguments) {
          if (typeof value !== 'string') {
            return false;
          }
          const parsed = new Date(value);
          if (Number.isNaN(parsed.getTime())) {
            return false;
          }
          const nowMs = Date.now();
          const targetMs = parsed.getTime();
          return targetMs > nowMs && targetMs <= nowMs + maxDays * MS_PER_DAY;
        },
      },
    });
  };
}

export class PlanOneOnOneDto {
  @ApiProperty({
    type: String,
    description:
      'Scheduled timestamp in strict ISO 8601 format (future, at most 90 days ahead)',
    example: '2026-12-10T10:00:00.000Z',
  })
  @IsNotEmpty()
  @IsISO8601(
    { strict: true },
    { message: 'scheduledAt must be a valid ISO 8601 date string' },
  )
  @IsFutureWithinDays(MAX_ONE_ON_ONE_PLAN_DAYS)
  scheduledAt!: string;

  @ApiPropertyOptional({
    minimum: MIN_ONE_ON_ONE_DURATION_MIN,
    maximum: MAX_ONE_ON_ONE_DURATION_MIN,
    default: 30,
    description: 'Duration in minutes (15–120, default 30)',
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_ONE_ON_ONE_DURATION_MIN)
  @Max(MAX_ONE_ON_ONE_DURATION_MIN)
  durationMin?: number;
}
