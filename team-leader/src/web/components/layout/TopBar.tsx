import { BellIcon, FireIcon, ListIcon, PhoneIcon, PlusIcon, SparkleIcon, UserPlusIcon, CalendarCheckIcon, TagIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/core/api';
import { parse } from '@/core/logic/dates';
import { useOverlays } from '../../app/OverlayProvider';
import { keys, useLeads, useNotifications, useProjects } from '../../data/hooks';
import { useNow } from '../../hooks/misc';
import { invalidate } from '../../hooks/useResource';
import { pron, useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { MenuItem, Popover } from '../ui/Popover';
import { useToast } from '../ui/Toast';

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

function Notifications() {
  const t = useT();
  const { fmt, lang } = useLocale();
  const now = useNow();
  const navigate = useNavigate();
  const toast = useToast();
  const { startCall } = useOverlays();
  const { data } = useNotifications();
  const leads = useLeads();
  const projects = useProjects();
  const [swing, setSwing] = useState(false);
  const alerted = useRef(false);
  const unread = data?.filter((n) => !n.read).length ?? 0;

  // Hot-lead alert: a toast with a Call action and a single bell swing (no loop).
  useEffect(() => {
    if (alerted.current || !data || !leads.data) return;
    const hot = data.find((n) => n.kind === 'hot_lead' && !n.read);
    const lead = hot && leads.data.find((l) => l.id === hot.leadId);
    if (!hot || !lead) return;
    alerted.current = true;
    const id = window.setTimeout(() => {
      setSwing(true);
      toast({
        tone: 'hot',
        message: t(`states.hot.${pron(lead.gender)}`, { name: lead.name[lang], score: fmt.number(Number(hot.params?.score ?? 0)) }),
        body: t('states.hotBody', { project: projects[String(hot.params?.projectId ?? lead.projectId)]?.name[lang] ?? '', minutes: fmt.count(Number(hot.params?.minutes ?? 10), 'minute') }),
        action: { label: t('common.call'), icon: <Icon icon={PhoneIcon} size={16} tone="inverted" />, onClick: () => startCall(lead.id, lead.phone) },
      });
    }, 4000);
    return () => window.clearTimeout(id);
  }, [data, leads.data, projects, toast, t, lang, fmt, startCall]);

  const icon = { hot_lead: FireIcon, new_lead: UserPlusIcon, visit_reminder: CalendarCheckIcon, broker_complaint: WarningCircleIcon, note_tag: TagIcon } as const;
  return (
    <Popover
      align="end"
      label={t('topbar.notifications')}
      panelClassName="w-drawer max-w-[90vw]"
      trigger={(props) => (
        <span className="relative inline-flex" onAnimationEnd={() => setSwing(false)}>
          <IconButton
            {...props}
            icon={BellIcon}
            label={t('topbar.notifications')}
            variant="outline"
            iconClassName={cn(swing && 'anim-bell')}
            onClick={() => {
              props.onClick();
              if (unread) void api.leads.markNotificationsRead().then(() => invalidate(keys.notifications));
            }}
          />
          {unread ? <span aria-hidden="true" className="absolute top-50 end-50 size-dot8 rounded-full bg-action-primary" /> : null}
        </span>
      )}
    >
      {(close) =>
        data && data.length ? (
          data.map((n) => {
            const lead = n.leadId ? leads.data?.find((l) => l.id === n.leadId) : undefined;
            if (!lead && !n.title) return null;
            const text =
              n.kind === 'broker_complaint' || n.kind === 'note_tag'
                ? t(`topbar.alert.${n.kind}`)
                : lead
                  ? n.kind === 'hot_lead'
                    ? t(`states.hot.${pron(lead.gender)}`, { name: lead.name[lang], score: fmt.number(Number(n.params?.score ?? 0)) })
                    : n.kind === 'new_lead'
                      ? `${t('topbar.newLead')} · ${lead.name[lang]}`
                      : `${t('agenda.kind.visit', { name: lead.name[lang] })}`
                  : (n.title ?? '');
            return (
              <MenuItem
                key={n.id}
                icon={<Icon icon={icon[n.kind]} size={18} tone={n.kind === 'hot_lead' ? 'hot' : 'secondary'} />}
                onSelect={() => {
                  close();
                  navigate(n.kind === 'note_tag' ? '/points' : lead ? `/leads/${lead.id}` : n.leadId ? `/leads/${n.leadId}` : '/agenda');
                }}
              >
                <span className="flex flex-col">
                  <span>{text}</span>
                  {n.kind === 'broker_complaint' || n.kind === 'note_tag' ? (
                    <Text variant="caption5" tone="secondary" dir="auto">
                      {n.body}
                    </Text>
                  ) : null}
                  <Text variant="caption5" tone="tertiary">
                    {fmt.relative(parse(n.at), now)}
                  </Text>
                </span>
              </MenuItem>
            );
          })
        ) : (
          <Text as="p" variant="body6" tone="secondary" className="p-100">
            {t('topbar.noNotifications')}
          </Text>
        )
      }
    </Popover>
  );
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT();
  const { openCopilot, setNewLeadOpen } = useOverlays();
  return (
    <div className="flex items-center gap-100 px-200 py-200 lg:px-400">
      <IconButton icon={ListIcon} label={t('nav.openMenu')} onClick={onMenu} className="lg:hidden" />
      <button
        type="button"
        onClick={() => openCopilot()}
        aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        className="flex min-w-0 flex-1 items-center gap-100 rounded-12 border border-ai-border bg-surface-secondary px-100 py-75 text-start transition-colors duration-200 hover:bg-ai-surface md:max-w-search md:flex-none md:w-search"
      >
        <Icon icon={SparkleIcon} size={20} tone="ai" weight="duotone" />
        <Text variant="body6" tone="tertiary" truncate className="flex-1">
          {t('topbar.search')}
        </Text>
        <kbd className="hidden rounded-6 bg-surface-secondary-subtle px-75 py-25 text-caption4 text-text-secondary sm:inline">{isMac ? t('topbar.shortcutMac') : t('topbar.shortcut')}</kbd>
      </button>
      <div className="hidden flex-1 md:block" />
      <Notifications />
      <span className="hidden sm:inline-flex">
        <Button variant="primary" icon={PlusIcon} onClick={() => setNewLeadOpen(true)}>
          {t('topbar.newLead')}
        </Button>
      </span>
    </div>
  );
}
