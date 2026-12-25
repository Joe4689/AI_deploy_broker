import { BuildingsIcon, CalendarCheckIcon, ClockIcon, DotsThreeIcon, PhoneIcon, WhatsappLogoIcon, MagnifyingGlassIcon, ListChecksIcon } from '@phosphor-icons/react';
import { useNavigate, useParams } from 'react-router';
import { parse } from '@/core/logic/dates';
import { useOverlays } from '../app/OverlayProvider';
import { LeadScoreBadge } from '../components/ai/AI';
import { Fact, Facts, StageTag } from '../components/lead/Lead';
import { sourceIcon } from '../components/lead/leadUtils';
import { Ltr } from '../components/primitives/Bidi';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Avatar, ErrorState, Skeleton } from '../components/ui/Display';
import { IconButton } from '../components/ui/IconButton';
import { MenuItem, Popover } from '../components/ui/Popover';
import { AIPanel } from '../features/workspace/AIPanel';
import { LeadThread } from '../features/thread/LeadThread';
import { useLead } from '../data/hooks';
import { useT } from '../i18n/LocaleProvider';
import { projectName } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';
import { NotFoundPage } from './NotFoundPage';

export function WorkspacePage() {
  const { leadId } = useParams();
  const t = useT();
  const ctx = useDescribe();
  const navigate = useNavigate();
  const { startCall, openBookVisit, openLogCall } = useOverlays();
  const lead = useLead(leadId);

  if (lead.error?.name === 'NotFoundError') return <NotFoundPage />;
  if (lead.error) return <ErrorState onRetry={lead.reload} />;
  if (!lead.data)
    return (
      <div className="flex flex-col gap-300">
        <Skeleton className="h-800 w-1/2" />
        <Skeleton className="h-chart w-full rounded-16" />
      </div>
    );
  const l = lead.data;
  const name = l.name[ctx.lang];

  return (
    <>
      <header className="flex flex-wrap items-center gap-200">
        <Avatar name={name} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-25">
          <span className="flex flex-wrap items-center gap-100">
            <Text as="h1" variant="heading5">
              {name}
            </Text>
            <LeadScoreBadge score={l.score} />
            <StageTag stage={l.stage} />
          </span>
          <Facts>
            <Fact icon={PhoneIcon} label={t('fact.phone')}>
              <Ltr>{ctx.fmt.phone(l.phone)}</Ltr>
            </Fact>
            <Fact icon={sourceIcon[l.source]} label={t('fact.source')}>
              {t(`source.${l.source}`)}
            </Fact>
            <Fact icon={BuildingsIcon} label={t('fact.project')}>
              {projectName(ctx, l.projectId)}
            </Fact>
            <Fact icon={ClockIcon} label={t('fact.added')}>
              {t('workspace.added', { ago: ctx.fmt.relative(parse(l.createdAt), ctx.now) })}
            </Fact>
          </Facts>
        </div>
        <div className="flex flex-wrap items-center gap-75">
          <Button variant="primary" icon={PhoneIcon} onClick={() => startCall(l.id, l.phone)}>
            {t('common.call')}
          </Button>
          <Button icon={WhatsappLogoIcon} onClick={() => navigate(`/chats/${l.id}`)}>
            {t('common.whatsapp')}
          </Button>
          <Button icon={CalendarCheckIcon} onClick={() => openBookVisit({ leadId: l.id })}>
            {t('common.bookVisit')}
          </Button>
          <Popover
            role="menu"
            align="end"
            label={t('common.moreActions')}
            trigger={(props) => <IconButton {...props} icon={DotsThreeIcon} label={t('common.moreActions')} variant="outline" />}
          >
            {(close) => (
              <>
                <MenuItem icon={<Icon icon={ListChecksIcon} size={16} tone="secondary" />} onSelect={() => { close(); openLogCall(l.id); }}>
                  {t('today.logCall')}
                </MenuItem>
                <MenuItem icon={<Icon icon={MagnifyingGlassIcon} size={16} tone="secondary" />} onSelect={() => { close(); navigate(`/properties?lead=${l.id}`); }}>
                  {t('nav.properties')}
                </MenuItem>
                <MenuItem icon={<Icon icon={BuildingsIcon} size={16} tone="secondary" />} onSelect={() => { close(); navigate(`/leads/${l.id}/matches`); }}>
                  {t('nav.matches')}
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]">
        <div className="flex h-[88vh] min-h-chart min-w-0 flex-col">
          <LeadThread lead={l} />
        </div>
        <aside aria-label={t('workspace.profile')} className="min-w-0">
          <AIPanel lead={l} />
        </aside>
      </div>
    </>
  );
}
