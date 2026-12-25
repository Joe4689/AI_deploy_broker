import { CompassIcon } from '@phosphor-icons/react';
import { LinkButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/Display';
import { useT } from '../i18n/LocaleProvider';

export function NotFoundPage() {
  const t = useT();
  return <EmptyState icon={CompassIcon} tone="subtle" title={t('states.notFound')} body={t('states.notFoundBody')} actions={<LinkButton to="/" variant="primary">{t('states.goToday')}</LinkButton>} />;
}
