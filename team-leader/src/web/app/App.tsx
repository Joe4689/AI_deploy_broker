import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Text } from '../components/primitives/Text';
import { Skeleton } from '../components/ui/Display';
import { ToastProvider } from '../components/ui/Toast';
import { LocaleProvider, useT } from '../i18n/LocaleProvider';
import { LoginPage } from '../pages/LoginPage';
import { ThemeProvider } from '../theme/ThemeProvider';
import { AuthProvider, useAuth } from './AuthProvider';
import { OverlayProvider } from './OverlayProvider';
import { PreferencesProvider } from './PreferencesProvider';
import { routes } from './routes';

const router = createBrowserRouter(routes);

function AuthGate() {
  const { status } = useAuth();
  const t = useT();

  if (status === 'restoring') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-200 bg-surface-primary px-200">
        <Skeleton className="h-400 w-card" />
        <Text variant="body6" tone="secondary">
          {t('auth.restoring')}
        </Text>
      </main>
    );
  }

  if (status === 'unauthenticated') {
    return <LoginPage />;
  }

  return (
    <OverlayProvider>
      <RouterProvider router={router} />
    </OverlayProvider>
  );
}

export function App() {
  return (
    <PreferencesProvider>
      <ThemeProvider>
        <LocaleProvider>
          <ToastProvider>
            <AuthProvider>
              <AuthGate />
            </AuthProvider>
          </ToastProvider>
        </LocaleProvider>
      </ThemeProvider>
    </PreferencesProvider>
  );
}
