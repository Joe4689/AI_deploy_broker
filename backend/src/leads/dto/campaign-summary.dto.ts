import { ApiProperty } from '@nestjs/swagger';
import { CampaignPlatform } from '@prisma/client';

export class CampaignSummaryDto {
  @ApiProperty({ description: 'Campaign unique identifier' })
  id!: string;

  @ApiProperty({ description: 'Campaign name' })
  name!: string;

  @ApiProperty({ enum: CampaignPlatform, description: 'Advertising platform' })
  platform!: CampaignPlatform;
}
