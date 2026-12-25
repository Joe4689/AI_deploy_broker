import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export enum ClientOfferResponse {
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
}

export class ClientResponseDto {
  @ApiProperty({
    enum: ClientOfferResponse,
    description: 'Client response to the offer (ACCEPTED or REJECTED)',
    example: ClientOfferResponse.ACCEPTED,
  })
  @IsEnum(ClientOfferResponse, {
    message: 'response must be either ACCEPTED or REJECTED',
  })
  response!: ClientOfferResponse;

  @ApiPropertyOptional({
    description: 'Optional note regarding the client decision (max 1000 characters)',
    example: 'Client accepted payment plan terms and scheduled contract signing',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  note?: string;
}
