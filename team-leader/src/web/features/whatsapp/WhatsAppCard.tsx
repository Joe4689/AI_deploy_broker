import { CheckCircleIcon, NotePencilIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { api } from '@/core/api';
import { ltr } from '@/core/format';
import { parse } from '@/core/logic/dates';
import type { WhatsAppSender, WhatsAppStatus } from '@/core/types';
import { Bidi } from '../../components/primitives/Bidi';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Card, ErrorState, Skeleton, Tag } from '../../components/ui/Display';
import { Select } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { keys, useLeads, useWhatsApp, useWhatsAppSenders } from '../../data/hooks';
import { useNow } from '../../hooks/misc';
import { invalidate, patchCache } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';

const QR_SIZE = 232;

function StateLine({ tone, children }: { tone: 'success' | 'warning'; children: React.ReactNode }) {
  return (
    <div role="status" className={`flex items-center gap-75 rounded-8 px-200 py-100 ${tone === 'success' ? 'bg-surface-success-subtle' : 'bg-surface-warning-subtle'}`}>
      <Icon icon={tone === 'success' ? CheckCircleIcon : WarningCircleIcon} size={18} tone={tone} />
      <Text variant="body5" tone={tone}>
        {children}
      </Text>
    </div>
  );
}

function Templates({ templates }: Pick<WhatsAppStatus, 'templates'>) {
  const t = useT();
  const { lang, fmt } = useLocale();
  return (
    <>
      <Text variant="body6" tone="secondary">
        {t('settings.templatesHelp', { hours: fmt.number(24) })}
      </Text>
      <ul className="flex flex-col divide-y divide-border-primary">
        {templates.map((tpl) => (
          <li key={tpl.id} className="flex items-center gap-100 py-100">
            <Icon icon={NotePencilIcon} size={18} tone="secondary" />
            <Text variant="body5" className="flex-1">
              {tpl.name[lang]}
            </Text>
            <Tag tone={tpl.status === 'approved' ? 'success' : 'neutral'}>{tpl.status === 'approved' ? t('settings.approved') : t('settings.pending')}</Tag>
          </li>
        ))}
      </ul>
    </>
  );
}

function Connection({ status }: { status: WhatsAppStatus }) {
  const t = useT();
  const { fmt } = useLocale();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { state, reason, qr, phone, templates } = status;

  const change = async (ask: typeof api.whatsapp.connect) => {
    setBusy(true);
    try {
      const next = await ask();
      patchCache<WhatsAppStatus>(keys.whatsapp, () => next);
    } catch {
      toast({ tone: 'error', message: t('settings.wa.failed') });
    } finally {
      setBusy(false);
    }
  };
  const disconnect = (label: string) => (
    <Button size="sm" className="self-start" disabled={busy} onClick={() => void change(api.whatsapp.disconnect)}>
      {label}
    </Button>
  );

  switch (state) {
    case 'connected':
      return (
        <>
          <StateLine tone="success">{t(templates.length > 0 ? 'settings.connected' : 'settings.wa.connected', { phone: ltr(fmt.phone(phone)) })}</StateLine>
          {templates.length > 0 ? (
            <Templates templates={templates} />
          ) : (
            <Text variant="body6" tone="secondary">
              {t('settings.wa.phoneRule')} {t('settings.wa.privacy')}
            </Text>
          )}
          {disconnect(t('settings.wa.disconnect'))}
        </>
      );
    case 'reconnecting':
      return (
        <>
          <StateLine tone="warning">{t('settings.wa.reconnecting')}</StateLine>
          {disconnect(t('settings.wa.disconnect'))}
        </>
      );
    case 'connecting':
      return (
        <>
          <Text role="status" variant="body5" tone="secondary">
            {t('settings.wa.connecting')}
          </Text>
          {disconnect(t('settings.wa.cancel'))}
        </>
      );
    case 'scan_qr':
      return (
        <>
          <Text as="h3" variant="title4">
            {t('settings.wa.scan')}
          </Text>
          <Text variant="body6" tone="secondary">
            {t('settings.wa.steps')}
          </Text>
          {/* Phones read dark on light only, so the code keeps its own colors in the dark theme */}
          <QRCodeSVG value={qr ?? ''} size={QR_SIZE} marginSize={4} title={t('settings.wa.qrLabel')} className="self-center rounded-12" />
          {disconnect(t('settings.wa.cancel'))}
        </>
      );
    default:
      return (
        <>
          <StateLine tone="warning">{t(reason ? `settings.wa.reason.${reason}` : `settings.wa.state.${state}`)}</StateLine>
          {state === 'off' ? (
            <>
              <Text variant="body6" tone="secondary">
                {t('settings.wa.intro')} {t('settings.wa.privacy')}
              </Text>
              <Text variant="body6" tone="secondary">
                {t('settings.wa.risk')}
              </Text>
              <Button variant="primary" className="self-start" disabled={busy} onClick={() => void change(api.whatsapp.connect)}>
                {t('settings.wa.connect')}
              </Button>
            </>
          ) : null}
        </>
      );
  }
}

function SenderRow({ sender }: { sender: WhatsAppSender }) {
  const t = useT();
  const { lang, fmt } = useLocale();
  const now = useNow();
  const toast = useToast();
  const leads = useLeads();
  const [leadId, setLeadId] = useState('');
  const [busy, setBusy] = useState(false);

  const answer = async (saved: ReturnType<typeof api.whatsapp.ignoreSender>, message?: string) => {
    setBusy(true);
    try {
      await saved;
      if (message) toast({ message });
      invalidate(keys.whatsappSenders);
    } catch {
      toast({ tone: 'error', message: t('settings.wa.failed') });
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-col gap-75 py-100">
      <span className="flex items-center gap-75">
        <Text variant="body5" className="min-w-0 flex-1">
          <Bidi>{sender.name ?? t('settings.wa.noName')}</Bidi>
        </Text>
        <Text variant="caption5" tone="tertiary">
          {fmt.relative(parse(sender.lastMessageAt), now)}
        </Text>
      </span>
      <div className="flex flex-wrap items-end gap-75">
        <Select label={t('settings.wa.pickLead')} value={leadId} onChange={(e) => setLeadId(e.target.value)} fieldClassName="min-w-0 flex-1">
          <option value="" disabled />
          {(leads.data ?? []).map((lead) => (
            <option key={lead.id} value={lead.id}>
              {lead.name[lang]}
            </option>
          ))}
        </Select>
        <Button variant="primary" disabled={!leadId || busy} onClick={() => void answer(api.whatsapp.linkSender(sender.id, leadId), t('settings.wa.linked'))}>
          {t('settings.wa.link')}
        </Button>
        <Button disabled={busy} onClick={() => void answer(api.whatsapp.ignoreSender(sender.id))}>
          {t('settings.wa.ignore')}
        </Button>
      </div>
    </li>
  );
}

function Senders() {
  const t = useT();
  const { data } = useWhatsAppSenders();
  if (!data?.length) return null;
  return (
    <div className="flex flex-col gap-75 border-t border-border-primary pt-200">
      <Text as="h3" variant="title4">
        {t('settings.wa.senders')}
      </Text>
      <Text variant="body6" tone="secondary">
        {t('settings.wa.sendersHelp')}
      </Text>
      <ul className="flex flex-col divide-y divide-border-primary">
        {data.map((sender) => (
          <SenderRow key={sender.id} sender={sender} />
        ))}
      </ul>
    </div>
  );
}

export function WhatsAppCard() {
  const t = useT();
  const { data, error, reload } = useWhatsApp();
  return (
    <Card aria-labelledby="wa-title" className="flex flex-col gap-200">
      <Text as="h2" id="wa-title" variant="title2">
        {t('settings.whatsapp')}
      </Text>
      {error ? <ErrorState bare onRetry={reload} /> : data ? <Connection status={data} /> : <Skeleton className="h-800" />}
      <Senders />
    </Card>
  );
}
