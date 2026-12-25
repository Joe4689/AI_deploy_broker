import { useEffect, useMemo, useState } from 'react';
import { getMockMode } from '@/core/api';
import type { Broker, BrokerRow, TargetStatus } from '@/core/types';
import { useTeamBrokers } from '../../data/hooks';
import { useLocale, useT } from '../../i18n/LocaleProvider';

/** Brokers by id (names, gender and capacity are needed on every team screen). */
export function useBrokerMap(): Record<string, BrokerRow> {
  const { data } = useTeamBrokers();
  return useMemo(() => Object.fromEntries((data ?? []).map((r) => [r.broker.id, r])), [data]);
}

export const firstNameOf = (name: string) => name.split(' ')[0] ?? name;

/** "his" / "her" key suffix for a broker. */
export const bpron = (broker: Pick<Broker, 'gender'> | undefined) => (broker?.gender === 'female' ? 'her' : 'him');

export const paceBar: Record<TargetStatus, string> = { ahead: 'bg-action-primary', on_track: 'bg-action-primary', at_risk: 'bg-action-warning', behind: 'bg-action-error' };

/** Offline: `?mock=offline` or the browser says so. Team numbers go stale and reassign is off. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => getMockMode() !== 'offline' && (typeof navigator === 'undefined' || navigator.onLine));
  useEffect(() => {
    const update = () => setOnline(getMockMode() !== 'offline' && navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Localised broker name with "(you)" for the signed-in team leader. */
export function useBrokerLabel() {
  const t = useT();
  const { lang } = useLocale();
  return (b: Broker) => (b.isYou ? t('team.today.brokers.you', { name: b.name[lang] }) : b.name[lang]);
}
