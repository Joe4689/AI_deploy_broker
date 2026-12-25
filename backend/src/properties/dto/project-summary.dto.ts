import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProjectSummaryDto {
  @ApiProperty({ example: 'clh1proj0000000000000001' })
  id: string;

  @ApiProperty({ example: 'Palm Hills New Cairo' })
  name: string;

  @ApiProperty({ example: 'Palm Hills Developments' })
  developerName: string;

  @ApiProperty({ example: 'Cairo' })
  city: string;

  @ApiProperty({ example: 'New Cairo' })
  area: string;

  @ApiPropertyOptional({ example: 'Luxury residential compound in New Cairo', nullable: true })
  description?: string | null;
}
