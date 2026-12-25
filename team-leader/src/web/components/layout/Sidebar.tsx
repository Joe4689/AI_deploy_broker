import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { BuildingsIcon, CalendarBlankIcon, ChalkboardTeacherIcon, ChartLineUpIcon, ChatsCircleIcon, GearSixIcon, ReceiptIcon, SignOutIcon, SparkleIcon, SlidersHorizontalIcon, SunIcon, TargetIcon, TrendUpIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { NavLink } from 'react-router';
import { brand } from '@/core/theme/brand';
import { useAuth } from '../../app/AuthProvider';
import { usePreferences } from '../../app/PreferencesProvider';
import { useAgendaDay, useInbox, useLeads, useOverdue, useTeamReviews, useTeamSummary } from '../../data/hooks';
import { useNow } from '../../hooks/misc';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Avatar, CountBadge } from '../ui/Display';
import { IconButton } from '../ui/IconButton';

export function Logo() {
  return (
    <span className="flex items-center gap-100 px-100 pb-300">
      <span className="inline-flex size-avatar-sm items-center justify-center rounded-8 bg-action-primary">
        <Icon icon={SparkleIcon} size={18} tone="inverted" weight="fill" />
      </span>
      <Text variant="title1">{brand.name}</Text>
    </span>
  );
}

interface NavItemProps {
  to: string;
  icon: PhosphorIcon;
  label: string;
  count?: number;
  end?: boolean;
  onNavigate?: () => void;
}

/** Nav item: outline icon when inactive, duotone when active (150 ms tint). */
export function NavItem({ to, icon, label, count, end, onNavigate }: NavItemProps) {
  const { fmt } = useLocale();
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex h-control items-center gap-100 rounded-8 px-100 py-75 transition-colors duration-150 ease-brand',
          isActive ? 'bg-surface-primary-selected text-text-primary' : 'text-text-secondary hover:bg-surface-primary-hover hover:text-text-primary',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon icon={icon} size={22} weight={isActive ? 'duotone' : 'regular'} tone={isActive ? 'info' : 'secondary'} className="transition-colors duration-150 ease-brand" />
          <span className="flex-1 text-title4">{label}</span>
          {count !== undefined && count > 0 ? <CountBadge count={fmt.number(count)} active={isActive} /> : null}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const { lang } = useLocale();
  const { user } = usePreferences();
  const { isLive, signOut } = useAuth();
  const now = useNow(60_000);
  const leads = useLeads();
  const inbox = useInbox();
  const today = useAgendaDay(now);
  const overdue = useOverdue(now);
  const agendaCount = (today.data?.filter((i) => !i.done).length ?? 0) + (overdue.data?.length ?? 0);
  const unreadChats = inbox.data?.filter((c) => c.unread > 0).length ?? 0;
  const isLeader = user.role === 'team_leader';
  const teamSummary = useTeamSummary(isLeader);
  const reviews = useTeamReviews(isLeader);
  const toReview = reviews.data?.filter((r) => r.status === 'to_review').length ?? 0;

  return (
    <div className="flex h-full flex-col gap-50 bg-surface-secondary px-200 py-300">
      <Logo />
      <nav aria-label={t('nav.main')} className="flex flex-col gap-50">
        <Text as="h2" variant="caption3" tone="tertiary" className="px-100 pb-25">
          {t('team.nav.myWork')}
        </Text>
        <NavItem to="/" end icon={SunIcon} label={t('nav.today')} onNavigate={onNavigate} />
        <NavItem to="/chats" icon={ChatsCircleIcon} label={t('nav.chats')} count={unreadChats} onNavigate={onNavigate} />
        <NavItem to="/leads" icon={UsersThreeIcon} label={t('nav.leads')} count={leads.data?.length} onNavigate={onNavigate} />
        <NavItem to="/agenda" icon={CalendarBlankIcon} label={t('nav.agenda')} count={agendaCount} onNavigate={onNavigate} />
        <NavItem to="/properties" icon={BuildingsIcon} label={t('nav.properties')} onNavigate={onNavigate} />
        <NavItem to="/performance" icon={TrendUpIcon} label={t('nav.performance')} onNavigate={onNavigate} />
        {isLeader ? (
          <>
            <Text as="h2" variant="caption3" tone="tertiary" className="px-100 pt-200 pb-25">
              {t('team.nav.myTeam')}
            </Text>
            <NavItem to="/team" end icon={ChartLineUpIcon} label={t('team.nav.teamToday')} onNavigate={onNavigate} />
            <NavItem to="/team/leads" icon={UsersThreeIcon} label={t('team.nav.teamLeads')} count={teamSummary.data?.activeLeads} onNavigate={onNavigate} />
            <NavItem to="/team/coaching" icon={ChalkboardTeacherIcon} label={t('team.nav.coaching')} count={toReview} onNavigate={onNavigate} />
            <NavItem to="/team/targets" icon={TargetIcon} label={t('team.nav.targets')} onNavigate={onNavigate} />
            <NavItem to="/points" icon={SlidersHorizontalIcon} label={t('points.title')} onNavigate={onNavigate} />
            <NavItem to="/team/costs" icon={ReceiptIcon} label={t('costs.title')} onNavigate={onNavigate} />
          </>
        ) : null}
      </nav>
      <div className="flex-1" />
      <NavItem to="/settings" icon={GearSixIcon} label={t('nav.settings')} onNavigate={onNavigate} />
      <div className="flex items-center gap-100 rounded-12 bg-surface-primary p-100">
        <Avatar name={user.name[lang]} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Text variant="title4" truncate>
            {user.name[lang]}
          </Text>
          <Text variant="caption5" tone="tertiary" truncate>
            {isLeader ? `${user.title[lang]} · ${user.team[lang]}` : user.title[lang]}
          </Text>
        </div>
        {isLive ? (
          <IconButton
            icon={SignOutIcon}
            label={t('auth.signOut')}
            tooltip={t('auth.signOut')}
            onClick={() => void signOut()}
          />
        ) : null}
      </div>
    </div>
  );
}
