import type { RouteObject } from 'react-router';
import { AppShell, type RouteHandle } from '../components/layout/AppShell';
import { AgendaPage } from '../pages/AgendaPage';
import { ChatsPage } from '../pages/ChatsPage';
import { FoundationsPage } from '../pages/dev/FoundationsPage';
import { GalleryPage } from '../pages/dev/GalleryPage';
import { LeadsPage } from '../pages/LeadsPage';
import { MatchesPage } from '../pages/MatchesPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PerformancePage } from '../pages/PerformancePage';
import { PropertiesPage } from '../pages/PropertiesPage';
import { SettingsPage } from '../pages/SettingsPage';
import { TodayPage } from '../pages/TodayPage';
import { WorkspacePage } from '../pages/WorkspacePage';
import { BrokerDetailPage } from '../pages/team/BrokerDetailPage';
import { CoachingPage } from '../pages/team/CoachingPage';
import { CostsPage } from '../pages/team/CostsPage';
import { ScorePointsPage } from '../pages/ScorePointsPage';
import { TargetsPage } from '../pages/team/TargetsPage';
import { TeamLeadsPage } from '../pages/team/TeamLeadsPage';
import { TeamTodayPage } from '../pages/team/TeamTodayPage';

const h = (screen: RouteHandle['screen'], fullBleed = false): RouteHandle => ({ screen, fullBleed });

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <TodayPage />, handle: h('today') },
      { path: '/leads', element: <LeadsPage />, handle: h('leads') },
      { path: '/leads/:leadId', element: <WorkspacePage />, handle: h('workspace') },
      { path: '/leads/:leadId/matches', element: <MatchesPage />, handle: h('matches') },
      { path: '/chats', element: <ChatsPage />, handle: h('chats', true) },
      { path: '/chats/:leadId', element: <ChatsPage />, handle: h('chats', true) },
      { path: '/agenda', element: <AgendaPage />, handle: h('agenda') },
      { path: '/properties', element: <PropertiesPage />, handle: h('properties') },
      { path: '/performance', element: <PerformancePage />, handle: h('performance') },
      { path: '/team', element: <TeamTodayPage />, handle: h('team') },
      { path: '/team/leads', element: <TeamLeadsPage />, handle: h('team') },
      { path: '/team/brokers/:brokerId', element: <BrokerDetailPage />, handle: h('team') },
      { path: '/team/coaching', element: <CoachingPage />, handle: h('team') },
      { path: '/team/targets', element: <TargetsPage />, handle: h('team') },
      { path: '/team/costs', element: <CostsPage />, handle: h('team') },
      { path: '/settings', element: <SettingsPage />, handle: h('settings') },
      { path: '/points', element: <ScorePointsPage />, handle: h('settings') },
      { path: '/dev/foundations', element: <FoundationsPage />, handle: h('settings') },
      { path: '/dev/gallery', element: <GalleryPage />, handle: h('settings') },
      { path: '*', element: <NotFoundPage />, handle: h('today') },
    ],
  },
];
