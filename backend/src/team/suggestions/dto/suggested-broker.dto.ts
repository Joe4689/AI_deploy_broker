import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { BrokerFact } from '../broker-fit.util';

export class SuggestedBrokerFactDto {
  @ApiProperty({
    enum: ['deals_in_area', 'first_reply', 'knows_area', 'load'],
    example: 'first_reply',
  })
  kind!: BrokerFact['kind'];

  @ApiPropertyOptional({ example: 2 })
  count?: number;

  @ApiPropertyOptional({ example: 12 })
  minutes?: number;

  @ApiPropertyOptional({ example: 8 })
  active?: number;

  @ApiPropertyOptional({ example: 25 })
  capacity?: number;
}

export class SuggestedBrokerDto {
  @ApiProperty({ example: 'usr-cairo-broker-2' })
  userId!: string;

  @ApiProperty({ example: 'Salma Mahmoud' })
  fullName!: string;

  @ApiProperty({ example: 0.79 })
  fit!: number;

  @ApiProperty({ type: [SuggestedBrokerFactDto] })
  facts!: BrokerFact[];

  @ApiProperty({ example: 3 })
  active!: number;

  @ApiProperty({ example: 25 })
  capacity!: number;

  @ApiProperty({ example: false })
  overCapacity!: boolean;
}
