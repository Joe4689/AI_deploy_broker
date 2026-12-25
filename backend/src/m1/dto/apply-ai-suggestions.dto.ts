import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
} from 'class-validator';
import { AI_SUGGESTION_FIELDS } from '../m1.types';
import type { AiSuggestionField } from '../m1.types';

export class ApplyAiSuggestionsDto {
  @ApiProperty({
    enum: AI_SUGGESTION_FIELDS,
    isArray: true,
    minItems: 1,
    maxItems: 3,
    uniqueItems: true,
    description: 'Lead fields to apply from the AI analysis suggestions',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(AI_SUGGESTION_FIELDS, { each: true })
  fields!: AiSuggestionField[];
}
