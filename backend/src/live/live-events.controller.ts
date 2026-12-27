import { Controller, Headers, MessageEvent, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { interval, map, merge, Observable, of, takeUntil, timer } from 'rxjs';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { LiveEventsService } from './live-events.service';

// Proxies close a silent connection, often after 30 or 60 seconds
const PING_MS = 20_000;

@ApiTags('Live events')
@ApiBearerAuth()
@Roles(Role.BROKER, Role.TEAM_LEADER)
@Controller('live-events')
export class LiveEventsController {
  constructor(private readonly liveEventsService: LiveEventsService) {}

  @Sse()
  @ApiOperation({
    summary:
      'New WhatsApp messages, readings and scores as they happen (server-sent events). Ends when the access token expires',
  })
  stream(
    @CurrentUser() user: User,
    @Headers('authorization') authorization: string,
  ): Observable<MessageEvent> {
    const events = this.liveEventsService
      .forUser(user.id)
      .pipe(map((data): MessageEvent => ({ data })));
    // The first ping opens the response, so the page knows that it is connected
    const pings = merge(of(0), interval(PING_MS)).pipe(
      map((): MessageEvent => ({ data: { type: 'ping' } })),
    );
    return merge(events, pings).pipe(
      takeUntil(
        merge(
          timer(msUntilExpiry(authorization)),
          this.liveEventsService.stopping,
        ),
      ),
    );
  }
}

/** The guard has already checked the token. This only reads when it ends. */
function msUntilExpiry(authorization: string): number {
  const payload = authorization.split('.')[1] ?? '';
  const { exp } = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as { exp: number };
  return Math.max(0, exp * 1000 - Date.now());
}
