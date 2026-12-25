import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class ListAiSuggestionsQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'Also return applied or dismissed analyses (with resolvedAt set and no suggestions), so a chat can keep showing the intents of older messages',
  })
  @IsOptional()
  // Strict: only the literal strings 'true' / 'false' are accepted
  @Transform(({ value }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  includeResolved?: boolean;
}
