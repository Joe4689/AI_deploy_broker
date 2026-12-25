import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ToastProvider } from '../components/ui/Toast';
import { LocaleProvider } from '../i18n/LocaleProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { OverlayProvider } from './OverlayProvider';
import { PreferencesProvider } from './PreferencesProvider';
import { routes } from './routes';

const router = createBrowserRouter(routes);

export function App() {
  return (
    <PreferencesProvider>
      <ThemeProvider>
        <LocaleProvider>
          <ToastProvider>
            <OverlayProvider>
              <RouterProvider router={router} />
            </OverlayProvider>
          </ToastProvider>
        </LocaleProvider>
      </ThemeProvider>
    </PreferencesProvider>
  );
}
