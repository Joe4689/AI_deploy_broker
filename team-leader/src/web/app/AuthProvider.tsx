import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isMockApi, session } from '@/core/api';
import { resetSessionQueueState } from '@/core/api/live/leads';
import { clearCache } from '../hooks/useResource';

export type AuthStatus = 'restoring' | 'authenticated' | 'unauthenticated';

interface AuthValue {
  status: AuthStatus;
  isLive: boolean;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (isMockApi || session.isAuthenticated() ? 'authenticated' : 'restoring'));

  useEffect(() => {
    if (isMockApi) return;
    let active = true;
    void session.restore().then((user) => {
      if (!active) return;
      setStatus(user ? 'authenticated' : 'unauthenticated');
    });
    const unsub = session.subscribe(() => {
      if (!session.isAuthenticated()) {
        clearCache();
        resetSessionQueueState();
        setStatus('unauthenticated');
      } else {
        setStatus('authenticated');
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    clearCache();
    resetSessionQueueState();
    await session.login(email, password);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    await session.logout();
    clearCache();
    resetSessionQueueState();
    setStatus('unauthenticated');
  }, []);

  const value = useMemo<AuthValue>(() => ({ status, isLive: !isMockApi, signIn, signOut }), [status, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
