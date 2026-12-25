import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
  Type,
  ValidationPipe,
} from '@nestjs/common';
import { AiFeedbackTarget } from '@prisma/client';
import {
  CreateAiFeedbackDto,
  IntentFeedbackDto,
  ProfileUpdateFeedbackDto,
  ReactionFeedbackDto,
  ScoreFeedbackDto,
  SlotFeedbackDto,
  SuggestionFeedbackDto,
} from './dto';

const TARGET_DTO_MAP = new Map<string, Type<CreateAiFeedbackDto>>([
  [AiFeedbackTarget.INTENT, IntentFeedbackDto],
  [AiFeedbackTarget.SLOT, SlotFeedbackDto],
  [AiFeedbackTarget.PROFILE_UPDATE, ProfileUpdateFeedbackDto],
  [AiFeedbackTarget.SCORE, ScoreFeedbackDto],
  [AiFeedbackTarget.SUGGESTION, SuggestionFeedbackDto],
  [AiFeedbackTarget.REACTION, ReactionFeedbackDto],
]);

@Injectable()
export class AiFeedbackBodyPipe
  implements PipeTransform<unknown, Promise<CreateAiFeedbackDto>>
{
  private readonly validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  async transform(
    value: unknown,
    metadata: ArgumentMetadata = { type: 'body' },
  ): Promise<CreateAiFeedbackDto> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new BadRequestException('Request body must be a JSON object');
    }

    const rawTarget = (value as Record<string, unknown>).target;
    const dtoClass =
      typeof rawTarget === 'string' ? TARGET_DTO_MAP.get(rawTarget) : undefined;
    if (!dtoClass) {
      throw new BadRequestException(
        `target must be one of: ${Array.from(TARGET_DTO_MAP.keys()).join(', ')}`,
      );
    }

    return (await this.validationPipe.transform(value, {
      ...metadata,
      type: 'body',
      metatype: dtoClass,
    })) as CreateAiFeedbackDto;
  }
}
