import { ApiProperty } from '@nestjs/swagger';
import { DashboardPeriod } from './dashboard-query.dto';
import {
  TeamDashboardMemberRowDto,
  TeamDashboardTotalsDto,
} from './team-dashboard-member-row.dto';

export class TeamDashboardResponseDto {
  @ApiProperty({
    enum: DashboardPeriod,
    description: 'Selected period (today, week, month)',
  })
  period!: DashboardPeriod;

  @ApiProperty({
    description: 'Start of period in UTC (matching Cairo-local boundary)',
  })
  from!: string;

  @ApiProperty({
    description: 'End of period in UTC (matching Cairo-local boundary)',
  })
  to!: string;

  @ApiProperty({ type: TeamDashboardTotalsDto })
  totals!: TeamDashboardTotalsDto;

  @ApiProperty({ type: [TeamDashboardMemberRowDto] })
  members!: TeamDashboardMemberRowDto[];
}
