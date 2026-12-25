import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, isMockApi, session } from '@/core/api';
import type { CurrentUser, UserSettings } from '@/core/types';

type Patch = Parameters<typeof api.settings.update>[0];

interface PreferencesValue {
  settings: UserSettings;
  user: CurrentUser;
  update: (patch: Patch) => void;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

/** Settings are local-first: read synchronously at start so language and theme never flash. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => api.settings.getSync());
  const [user, setUser] = useState<CurrentUser>(() => api.settings.meSync());

  useEffect(() => {
    if (isMockApi) return;
    return session.subscribe(() => {
      setUser(api.settings.meSync());
    });
  }, []);

  const update = useCallback((patch: Patch) => {
    setSettings(api.settings.updateSync(patch));
  }, []);

  const value = useMemo(() => ({ settings, user, update }), [settings, user, update]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}
