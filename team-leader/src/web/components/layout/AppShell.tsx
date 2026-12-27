import { PhoneIcon, XIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Outlet, useMatches } from 'react-router';
import { getMockMode } from '@/core/api';
import type { CopilotScreen } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { useLead } from '../../data/hooks';
import { useLiveUpdates } from '../../data/useLiveUpdates';
import { useHotkey } from '../../hooks/misc';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { AIUnavailableBanner } from '../ai/AI';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { CopilotPanel } from '../../features/copilot/CopilotPanel';
import { LogCallDrawer } from '../../features/calls/LogCallDrawer';
import { BookVisitModal } from '../../features/visits/BookVisitModal';
import { NewLeadModal } from '../../features/leads/NewLeadModal';
import { TeamOverlayProvider } from '../../features/team/TeamOverlays';

export interface RouteHandle {
  screen: CopilotScreen;
  fullBleed?: boolean;
}

/** While a call is in progress (desktop has no dialer to come back from), a bar offers "I'm back". */
function ActiveCallBar() {
  const t = useT();
  const { lang } = useLocale();
  const { activeCall, finishCall } = useOverlays();
  const lead = useLead(activeCall?.leadId);
  if (!activeCall) return null;
  return (
    <div role="status" className="mx-200 mb-100 flex items-center gap-100 rounded-12 bg-surface-inverted px-200 py-100 lg:mx-400">
      <Icon icon={PhoneIcon} size={18} tone="inverted" weight="fill" />
      <Text variant="body5" tone="inverted" className="flex-1">
        {lead.data ? t('callLog.inProgress', { name: lead.data.name[lang] }) : t('common.loading')}
      </Text>
      <Button variant="primary" size="sm" onClick={finishCall}>
        {t('callLog.back')}
      </Button>
    </div>
  );
}

export function AppShell() {
  const t = useT();
  const matches = useMatches();
  const { openCopilot, copilotOpen, closeCopilot } = useOverlays();
  const [menuOpen, setMenuOpen] = useState(false);
  const handle = [...matches].reverse().find((m) => (m.handle as RouteHandle | undefined)?.screen)?.handle as RouteHandle | undefined;
  const screen = handle?.screen ?? 'today';
  useLiveUpdates();

  useHotkey(
    'k',
    (e) => {
      e.preventDefault();
      if (copilotOpen) closeCopilot();
      else openCopilot();
    },
    { mod: true },
  );

  return (
    <TeamOverlayProvider>
    <div className="flex min-h-dvh bg-surface-primary">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-200 focus:top-200 focus:z-50 focus:rounded-8 focus:bg-surface-inverted focus:px-200 focus:py-100 focus:text-text-inverted">
        {t('topbar.skip')}
      </a>
      <aside className="sticky top-0 hidden h-dvh w-sidebar shrink-0 border-e border-border-primary lg:block">
        <Sidebar />
      </aside>
      {menuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label={t('nav.closeMenu')} className="absolute inset-0 bg-overlay-scrim anim-fade" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-sidebar border-e border-border-primary anim-fade">
            <Sidebar onNavigate={() => setMenuOpen(false)} />
            <IconButton icon={XIcon} label={t('nav.closeMenu')} className="absolute top-200 end-100" onClick={() => setMenuOpen(false)} />
          </div>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMenuOpen(true)} />
        <ActiveCallBar />
        <main id="main" tabIndex={-1} className={cn('flex min-w-0 flex-1 flex-col gap-300 px-200 pt-75 pb-500 focus:outline-none lg:px-400')}>
          {getMockMode() === 'ai-off' ? <AIUnavailableBanner /> : null}
          <Outlet />
        </main>
      </div>
      <CopilotPanel screen={screen} />
      <LogCallDrawer />
      <BookVisitModal />
      <NewLeadModal />
    </div>
    </TeamOverlayProvider>
  );
}
