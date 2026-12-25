import { UserPlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, DuplicatePhoneError } from '@/core/api';
import { normalizeEgyptPhone } from '@/core/logic/phone';
import type { LeadSource } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { keys, useProjects } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';

const SOURCES: LeadSource[] = ['facebook', 'portal', 'referral', 'whatsapp'];

function NewLeadForm({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { lang } = useLocale();
  const toast = useToast();
  const navigate = useNavigate();
  const projects = useProjects();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [projectId, setProjectId] = useState('mv-icity');
  const [source, setSource] = useState<LeadSource>('referral');
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);

  const projectList = Object.values(projects);
  const selectedProjectId = projects[projectId] ? projectId : (projectList[0]?.id ?? '');

  const save = async () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('newLead.nameError');
    if (!normalizeEgyptPhone(phone)) next.phone = t('newLead.phoneError');
    setErrors(next);
    if (next.name || next.phone) return;
    setSaving(true);
    try {
      const lead = await api.leads.create({ name, phone, projectId: selectedProjectId, source });
      invalidate(keys.leads, keys.queue, keys.today);
      toast({ message: t('newLead.added', { name: lead.name[lang] }) });
      onClose();
      navigate(`/leads/${lead.id}`);
    } catch (error) {
      if (error instanceof DuplicatePhoneError) setErrors({ phone: t('newLead.duplicate', { name: error.existing.name[lang] }) });
      else toast({ tone: 'error', message: t('states.sectionError') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      titleId="new-lead-title"
      title={t('newLead.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={UserPlusIcon} loading={saving} onClick={() => void save()}>
            {t('newLead.save')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-200"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Text as="p" variant="body6" tone="secondary">
          {t('newLead.body')}
        </Text>
        <Input label={t('newLead.name')} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
        <Input label={t('newLead.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} helper={t('newLead.phoneHelp')} inputMode="tel" dir="ltr" className="text-start" />
        {projectList.length > 0 ? (
          <Select label={t('newLead.project')} value={selectedProjectId} onChange={(e) => setProjectId(e.target.value)}>
            {projectList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name[lang]}
              </option>
            ))}
          </Select>
        ) : null}
        <Select label={t('newLead.source')} value={source} onChange={(e) => setSource(e.target.value as LeadSource)}>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {t(`source.${s}`)}
            </option>
          ))}
        </Select>
        <button type="submit" className="sr-only">
          {t('newLead.save')}
        </button>
      </form>
    </Modal>
  );
}

export function NewLeadModal() {
  const { newLeadOpen, setNewLeadOpen } = useOverlays();
  if (!newLeadOpen) return null;
  return <NewLeadForm onClose={() => setNewLeadOpen(false)} />;
}
