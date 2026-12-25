import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { FacebookLogoIcon, GlobeIcon, HandshakeIcon, WhatsappLogoIcon } from '@phosphor-icons/react';
import { HOUR, parse } from '@/core/logic/dates';
import type { Lead, LeadSource } from '@/core/types';

export const sourceIcon: Record<LeadSource, PhosphorIcon> = { facebook: FacebookLogoIcon, portal: GlobeIcon, referral: HandshakeIcon, whatsapp: WhatsappLogoIcon };

export type Turn = 'yours' | 'yoursLate' | 'lead' | 'scheduled' | 'noFirstReply';

export function turnOf(lead: Lead, now: Date): Turn {
  if (lead.waiting.kind === 'no_first_reply') return 'noFirstReply';
  if (lead.waitingOn === 'scheduled') return 'scheduled';
  if (lead.waitingOn === 'broker') return now.getTime() - parse(lead.waiting.since).getTime() > 2 * HOUR ? 'yoursLate' : 'yours';
  return 'lead';
}
