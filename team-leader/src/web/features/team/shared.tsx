import { LockSimpleIcon, UserIcon, UsersThreeIcon, WarningCircleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { getViewRole } from '@/core/api';
import type { BrokerStatus, TargetStatus } from '@/core/types';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { LinkButton } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Controls';
import { EmptyState, Tag, type TagTone } from '../../components/ui/Display';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';

const statusTone: Record<BrokerStatus, TagTone> = { on_track: 'success', at_capacity: 'warning', needs_coaching: 'error', behind: 'error' };
const paceTone: Record<TargetStatus, TagTone> = { ahead: 'success', on_track: 'success', at_risk: 'warning', behind: 'error' };

export function StatusTag({ status }: { status: BrokerStatus }) {
  const t = useT();
  return <Tag tone={statusTone[status]}>{t(`team.status.${status}`)}</Tag>;
}

export function PaceTag({ status }: { status: TargetStatus }) {
  const t = useT();
  return <Tag tone={paceTone[status]}>{t(`team.pace.${status}`)}</Tag>;
}

/** Thin bar without the progressbar role (the number next to it is the accessible value). */
export function MiniBar({ value, max, fill, className }: { value: number; max: number; fill: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span aria-hidden="true" className={cn('block h-75 w-full overflow-hidden rounded-full bg-surface-secondary-subtle', className)}>
      <span className={cn('block h-full rounded-full', fill)} style={{ width: `${pct}%` }} />
    </span>
  );
}

export function OfflineBanner({ asOf }: { asOf: string }) {
  const t = useT();
  return (
    <div role="status" className="flex items-start gap-100 rounded-12 border border-border-action-primary bg-surface-warning-subtle px-200 py-100">
      <Icon icon={WarningCircleIcon} size={20} tone="warning" />
      <Text variant="body6">{t('team.states.offline', { time: asOf })}</Text>
    </div>
  );
}

/** Team pages are for team leaders. A broker who opens one sees why and a way back. */
export function RoleGate({ children }: { children: ReactNode }) {
  const t = useT();
  if (getViewRole() === 'broker') {
    return (
      <EmptyState
        icon={LockSimpleIcon}
        tone="secondary"
        title={t('team.states.permTitle')}
        body={t('team.states.permBody')}
        actions={
          <LinkButton to="/" icon={UserIcon}>
            {t('team.states.back')}
          </LinkButton>
        }
        className="mx-auto mt-400 w-full max-w-modal"
      />
    );
  }
  return <>{children}</>;
}

/** "My work | Team" switch shown on both Today screens. */
export function ViewSwitch() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const value = pathname.startsWith('/team') ? 'team' : 'mine';
  return (
    <SegmentedControl
      label={t('team.switch.label')}
      value={value}
      onChange={(v) => navigate(v === 'team' ? '/team' : '/')}
      options={[
        { value: 'mine', label: <><Icon icon={UserIcon} size={16} tone="inherit" />{t('team.switch.myWork')}</> },
        { value: 'team', label: <><Icon icon={UsersThreeIcon} size={16} tone="inherit" />{t('team.switch.team')}</> },
      ]}
    />
  );
}
