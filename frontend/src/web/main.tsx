import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '@/core/api';
import { brand } from '@/core/theme/brand';
import { App } from './app/App';
import { bootstrap } from './app/bootstrap';
import { initI18n } from './i18n/i18n';
import './styles/index.css';

bootstrap();
const settings = api.settings.getSync();
initI18n(settings.language);
document.title = brand.name;
document.documentElement.lang = settings.language === 'ar' ? 'ar-EG' : 'en';
document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found in index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
