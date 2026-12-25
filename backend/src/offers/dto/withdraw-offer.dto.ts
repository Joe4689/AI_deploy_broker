import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length } from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class WithdrawOfferDto {
  @ApiProperty({
    description: 'Reason for withdrawing the offer (3..500 characters)',
    example: 'Client selected an alternative project unit',
    minLength: 3,
    maxLength: 500,
  })
  @IsNotEmpty()
  @IsString()
  @Length(3, 500, {
    message: 'reason must be between 3 and 500 characters',
  })
  @NoControlCharacters({ allowNewlines: true })
  reason!: string;
}
