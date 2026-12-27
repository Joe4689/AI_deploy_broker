import { BuildingsIcon, ChatCircleIcon, MicrophoneIcon, PhoneIcon, SparkleIcon, TagIcon, BedIcon, KeyIcon, WarningCircleIcon, WhatsappLogoIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '@/core/api';
import { isolate } from '@/core/format';
import { parse } from '@/core/logic/dates';
import type { AIResult, AreaKey, Bucket, ChatDetail, ChatDetailName, Lead, Match, SlotKey, SlotValue, UnitType } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { AIChip, Confidence, LeadScoreBadge, ScoreNoteCard, ScoreReasons } from '../../components/ai/AI';
import { Bidi } from '../../components/primitives/Bidi';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Fact, Facts } from '../../components/lead/Lead';
import { Button } from '../../components/ui/Button';
import { Card, ErrorState, Skeleton, Tag } from '../../components/ui/Display';
import { Input, Select } from '../../components/ui/Field';
import { SegmentedControl } from '../../components/ui/Controls';
import { MenuItem, Popover } from '../../components/ui/Popover';
import { useToast } from '../../components/ui/Toast';
import { keys, useMatches, useMessages } from '../../data/hooks';
import { useCountUp } from '../../hooks/misc';
import { invalidate } from '../../hooks/useResource';
import { pron, useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { chatDetailText, failedText, MORE_DETAILS, nextActionDay, SLOT_DETAIL, SLOT_ORDER, slotValueText, type DescribeCtx } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';

const AREAS: AreaKey[] = [
  'new_cairo',
  'fifth_settlement',
  'mostakbal',
  'madinaty',
  'el_shorouk',
  'new_heliopolis',
  'heliopolis',
  'maadi',
  'new_capital_road',
  'new_capital',
  'sheikh_zayed',
  'new_zayed',
  'october',
  'october_gardens',
  'north_coast',
  'new_alamein',
  'ras_el_hekma',
  'sidi_abdelrahman',
  'dabaa',
  'ain_sokhna',
  'el_gouna',
];
const TYPES: UnitType[] = ['apartment', 'studio', 'duplex', 'penthouse', 'townhouse', 'twin_house', 'villa', 'chalet', 'office', 'retail', 'clinic', 'fnb', 'other'];

/* ------------------------------------------------------------------ Score card */

const animated = new Set<string>();

const trendClass: Record<Bucket, { last: string; earlier: string }> = {
  hot: { last: 'bg-lead-hot', earlier: 'bg-lead-hot-subtle' },
  warm: { last: 'bg-lead-warm', earlier: 'bg-lead-warm-subtle' },
  cold: { last: 'bg-lead-cold', earlier: 'bg-lead-cold-subtle' },
};

function TrendBars({ trend, bucket, label }: { trend: number[]; bucket: Bucket; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex h-400 items-end gap-25">
      {trend.map((v, i) => (
        <span key={i} className={cn('w-75 rounded-2', trendClass[bucket][i === trend.length - 1 ? 'last' : 'earlier'])} style={{ height: `${Math.max(8, v)}%` }} />
      ))}
    </span>
  );
}

export function ScoreCard({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const { startCall } = useOverlays();
  const value = lead.score.value;
  const first = !animated.has(lead.id);
  const shown = useCountUp(value?.score ?? null, first);
  if (value && first) animated.add(lead.id);

  if (lead.score.note || !value) {
    return (
      <Card aria-label={t(lead.score.note ? `score.note.${lead.score.note}.title` : 'score.paused')}>
        <ScoreNoteCard score={lead.score} />
      </Card>
    );
  }
  const trendFrom = value.trend[0] ?? value.score;
  const diff = value.score - trendFrom;
  const trendKey = diff > 0 ? 'score.trendUp' : diff < 0 ? 'score.trendDown' : 'score.trendFlat';
  const day = value.nextAction ? nextActionDay(ctx, value.nextAction) : '';

  return (
    <Card aria-label={t('score.aria', { score: ctx.fmt.number(value.score), bucket: t(`bucket.${value.bucket}`) })} className="flex flex-col gap-200">
      <div className="flex items-end gap-100">
        <div className="flex min-w-0 flex-1 flex-col gap-25">
          <span className="flex items-center gap-100">
            <Text variant="heading3" tone={value.bucket} className="tabular">
              {ctx.fmt.number(shown ?? value.score)}
            </Text>
            <LeadScoreBadge score={lead.score} hideNumber />
          </span>
          <Text variant="caption5" tone="tertiary">
            {t('score.outOf', { max: ctx.fmt.number(100) })}
          </Text>
        </div>
        {value.trend.length > 1 ? (
          <div className="flex flex-col items-end gap-50">
            <TrendBars trend={value.trend} bucket={value.bucket} label={t('score.trendAria', { n: ctx.fmt.number(value.trend.length) })} />
            <Text variant="caption5" tone="tertiary">
              {t(trendKey, { from: ctx.fmt.number(trendFrom), n: ctx.fmt.number(value.trend.length) })}
            </Text>
          </div>
        ) : null}
      </div>
      <hr className="border-border-primary" />
      <div className="flex flex-col gap-100">
        <Text as="h3" variant="title4">
          {t('score.topReasons')}
        </Text>
        {lead.score.reasons?.length ? (
          <ScoreReasons reasons={lead.score.reasons} className="text-body6" />
        ) : (
          <Text variant="body6" tone="secondary">
            {t('score.noReasons')}
          </Text>
        )}
      </div>
      {value.nextAction ? (
        <div className="flex flex-col gap-75">
          <span className="inline-flex items-center gap-50">
            <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
            <Text variant="caption3" tone="ai">
              {t('ai.suggested')}
            </Text>
          </span>
          <Button variant="primary" icon={PhoneIcon} full onClick={() => startCall(lead.id, lead.phone)}>
            {day ? t('nextAction.primary', { day }) : t(`nextAction.button.${value.nextAction.kind}`)}
          </Button>
        </div>
      ) : null}
      <Popover
        role="menu"
        label={t('score.notRightTitle')}
        trigger={(props) => (
          <button type="button" {...props} className="w-fit rounded-4 text-caption4 text-text-link hover:underline">
            {t('score.notRight')}
          </button>
        )}
      >
        {(close) =>
          (['too_high', 'too_low', ...(value.nextAction ? (['wrong_next_step'] as const) : [])] as const).map((reason) => (
            <MenuItem
              key={reason}
              onSelect={() => {
                close();
                void api.corrections.submit({ target: 'score', leadId: lead.id, reason }).then(() => toast({ message: t('common.savedTraining') }));
              }}
            >
              {t(reason === 'too_high' ? 'score.tooHigh' : reason === 'too_low' ? 'score.tooLow' : 'score.wrongStep')}
            </MenuItem>
          ))
        }
      </Popover>
    </Card>
  );
}

/* ------------------------------------------------------------------ Slots ("What he's looking for") */

/** `withBedrooms` is false when the profile has nowhere to keep them. */
function SlotEditor({ slot, value, withBedrooms, onSave, onCancel }: { slot: SlotKey; value: SlotValue | null; withBedrooms: boolean; onSave: (v: SlotValue) => void; onCancel: () => void }) {
  const t = useT();
  const { fmt } = useLocale();
  const [min, setMin] = useState(value?.kind === 'budget' ? String(value.min / 1_000_000) : '');
  const [max, setMax] = useState(value?.kind === 'budget' ? String(value.max / 1_000_000) : '');
  const [area, setArea] = useState<AreaKey>(value?.kind === 'area' ? value.area : 'new_cairo');
  const [type, setType] = useState<UnitType>(value?.kind === 'unit' ? value.unitType : 'apartment');
  const [beds, setBeds] = useState(value?.kind === 'unit' && value.bedrooms ? String(value.bedrooms) : '3');
  const [plan, setPlan] = useState<'installments' | 'cash'>(value?.kind === 'payment' ? value.plan : 'installments');
  const [year, setYear] = useState(value?.kind === 'delivery' ? String(value.year) : '2028');
  const build = (): SlotValue | null => {
    if (slot === 'budget') {
      const a = Number(min) * 1_000_000;
      const b = Number(max || min) * 1_000_000;
      return a > 0 ? { kind: 'budget', min: a, max: Math.max(a, b) } : null;
    }
    if (slot === 'area') return { kind: 'area', area };
    if (slot === 'unit') return { kind: 'unit', unitType: type, ...(withBedrooms ? { bedrooms: Number(beds) || 1 } : {}) };
    if (slot === 'payment') return { kind: 'payment', plan, years: value?.kind === 'payment' ? value.years : undefined };
    return { kind: 'delivery', year: Number(year) };
  };
  return (
    <form
      className="flex flex-col gap-100 rounded-12 border border-ai-border bg-ai-surface p-100"
      onSubmit={(e) => {
        e.preventDefault();
        const v = build();
        if (v) onSave(v);
      }}
    >
      {slot === 'budget' ? (
        <div className="flex gap-75">
          <Input label={t('slot.min')} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} dir="ltr" />
          <Input label={t('slot.max')} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} dir="ltr" />
        </div>
      ) : slot === 'area' ? (
        <Select label={t('slot.area')} value={area} onChange={(e) => setArea(e.target.value as AreaKey)}>
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {t(`area.${a}`)}
            </option>
          ))}
        </Select>
      ) : slot === 'unit' ? (
        <div className="flex gap-75">
          <Select label={t('slot.unit')} value={type} onChange={(e) => setType(e.target.value as UnitType)} fieldClassName="flex-1">
            {TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`propertyKind.${x}`)}
              </option>
            ))}
          </Select>
          {withBedrooms ? <Input label={t('slot.bedrooms')} inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value.replace(/\D/g, ''))} fieldClassName="w-label-col" /> : null}
        </div>
      ) : slot === 'payment' ? (
        <SegmentedControl
          label={t('slot.payment')}
          value={plan}
          onChange={setPlan}
          options={[
            { value: 'installments', label: t('slot.installments') },
            { value: 'cash', label: t('slot.cash') },
          ]}
        />
      ) : (
        <Select label={t('slot.year')} value={year} onChange={(e) => setYear(e.target.value)}>
          {[2026, 2027, 2028, 2029, 2030].map((y) => (
            <option key={y} value={y}>
              {fmt.year(y)}
            </option>
          ))}
        </Select>
      )}
      <Text variant="caption5" tone="ai">
        {t('slot.editHelp')}
      </Text>
      <div className="flex justify-end gap-75">
        <Button size="sm" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button size="sm" variant="primary" type="submit">
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

/** The live profile only holds a budget, an area and a type. The other details stay in the chat. */
const isLiveProfile = (lead: Lead) => lead.chatDetails !== undefined && !lead.slots.payment && !lead.slots.delivery;

/** What the client said, in their own words. `inChat` puts it under the value of the profile. */
function ChatValue({ detail, inChat, ctx }: { detail: ChatDetail; inChat?: boolean; ctx: DescribeCtx }) {
  const t = useT();
  const value = chatDetailText(ctx, detail);
  return (
    <span className="flex max-w-full flex-col items-end gap-25 text-end">
      {detail.needsReview ? (
        <AIChip label={t('ai.pleaseConfirm', { value })} confidence="low" animate={false} />
      ) : inChat ? (
        <Text variant="caption4" tone="secondary">
          {t('slot.inChat', { value })}
        </Text>
      ) : (
        <Text variant="body4">
          <Bidi>{value}</Bidi>
        </Text>
      )}
      <span className="flex items-center gap-50">
        <Text variant="caption5" tone="tertiary">
          {t('chatDetail.source', { words: isolate(detail.words), when: ctx.fmt.relative(parse(detail.at), ctx.now) })}
        </Text>
        <Confidence value={detail.confidence} />
      </span>
      {detail.extractionKind === 'explicit' ? null : <Tag tone="ai">{t(`chatDetail.kind.${detail.extractionKind}`)}</Tag>}
    </span>
  );
}

const said = (lead: Lead, name: ChatDetailName) => lead.chatDetails?.filter((detail) => detail.name === name) ?? [];

/** A detail that is only in the chat, so there is nothing to edit. */
function ChatDetailRow({ lead, name, label, ctx }: { lead: Lead; name: ChatDetailName; label: string; ctx: DescribeCtx }) {
  const t = useT();
  const details = said(lead, name);
  return (
    <li className="flex items-start gap-100 py-100">
      <Text variant="body6" tone="secondary" className="shrink-0">
        {label}
      </Text>
      <span className="flex min-w-0 flex-1 flex-col items-end gap-75">
        {details.length ? (
          details.map((detail) => <ChatValue key={`${detail.messageId}-${detail.words}`} detail={detail} ctx={ctx} />)
        ) : (
          <Text variant="caption4" tone="tertiary">
            {t('slot.notGiven')}
          </Text>
        )}
      </span>
    </li>
  );
}

function SlotRow({ lead, slot, result, ctx }: { lead: Lead; slot: SlotKey; result: AIResult<SlotValue> | undefined; ctx: DescribeCtx }) {
  const t = useT();
  const toast = useToast();
  const messages = useMessages(lead.id);
  const [editing, setEditing] = useState(false);
  const source = result?.sourceMessageId ? messages.data?.find((m) => m.id === result.sourceMessageId) : undefined;
  const low = result?.status === 'low_confidence';
  const label = t(`slot.${slot}`);
  const inChat = said(lead, SLOT_DETAIL[slot]);

  const save = (value: SlotValue) => {
    void api.leads.updateSlot(lead.id, slot, value).then(() => {
      setEditing(false);
      toast({ message: t('common.savedTraining') });
      invalidate(keys.lead(lead.id), keys.matches(lead.id), keys.leads);
    });
  };

  return (
    <li className="flex flex-col gap-75 py-100">
      <div className="flex items-start gap-100">
        <Text variant="body6" tone="secondary" className="shrink-0">
          {label}
        </Text>
        <span className="flex min-w-0 flex-1 flex-col items-end gap-75">
          {editing ? null : result?.value ? (
            low ? (
              <button type="button" onClick={() => setEditing(true)} aria-label={t('slot.edit', { slot: label })} className="rounded-full">
                <AIChip label={t('ai.pleaseConfirm', { value: slotValueText(ctx, result.value) })} confidence="low" animate={false} />
              </button>
            ) : (
              <span className="flex flex-col items-end gap-25">
                <button type="button" onClick={() => setEditing(true)} aria-label={`${t('slot.edit', { slot: label })}: ${slotValueText(ctx, result.value)}`} className="rounded-4 text-end hover:underline">
                  <Text variant="body4">
                    <Bidi>{slotValueText(ctx, result.value)}</Bidi>
                  </Text>
                </button>
                <span className="flex items-center gap-50">
                  {source ? (
                    <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-25">
                      <Icon
                        icon={source.kind === 'voice' ? MicrophoneIcon : ChatCircleIcon}
                        size={14}
                        tone="subtle"
                        label={source.kind === 'voice' ? t('slot.fromVoice', { time: ctx.fmt.time(parse(source.sentAt)) }) : t('slot.fromText', { time: ctx.fmt.time(parse(source.sentAt)) })}
                      />
                      {ctx.fmt.time(parse(source.sentAt))}
                    </Text>
                  ) : null}
                  {result.confidence !== undefined ? <Confidence value={result.confidence} /> : null}
                </span>
              </span>
            )
          ) : (
            <button type="button" onClick={() => setEditing(true)} aria-label={inChat.length ? t('slot.edit', { slot: label }) : undefined} className="rounded-4 text-caption4 text-text-link hover:underline">
              {t(inChat.length ? 'slot.notInProfile' : 'slot.notGiven')}
            </button>
          )}
          {inChat.map((detail) => (
            <ChatValue key={`${detail.messageId}-${detail.words}`} detail={detail} inChat ctx={ctx} />
          ))}
        </span>
      </div>
      {editing ? <SlotEditor slot={slot} value={result?.value ?? null} withBedrooms={!isLiveProfile(lead)} onSave={save} onCancel={() => setEditing(false)} /> : null}
    </li>
  );
}

export function SlotsCard({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const [showsMore, setShowsMore] = useState(false);
  const given = MORE_DETAILS.filter((name) => said(lead, name).length > 0);
  const missing = MORE_DETAILS.filter((name) => !given.includes(name));
  return (
    <Card aria-labelledby="slots-title" className="flex flex-col gap-100">
      <div className="flex items-center gap-75">
        <Text as="h2" id="slots-title" variant="title3" className="flex-1">
          {t(`workspace.looking.${pron(lead.gender)}`)}
        </Text>
        <span className="inline-flex items-center gap-50">
          <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
          <Text variant="caption4" tone="ai">
            {t('workspace.filledFromChat')}
          </Text>
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border-primary">
        {SLOT_ORDER.map((slot) =>
          isLiveProfile(lead) && (slot === 'payment' || slot === 'delivery') ? (
            <ChatDetailRow key={slot} lead={lead} name={SLOT_DETAIL[slot]} label={t(`slot.${slot}`)} ctx={ctx} />
          ) : (
            <SlotRow key={slot} lead={lead} slot={slot} result={lead.slots[slot]} ctx={ctx} />
          ),
        )}
        {[...given, ...(showsMore ? missing : [])].map((name) => (
          <ChatDetailRow key={name} lead={lead} name={name} label={t(`chatDetail.label.${name}`)} ctx={ctx} />
        ))}
      </ul>
      {missing.length ? (
        <button type="button" aria-expanded={showsMore} onClick={() => setShowsMore(!showsMore)} className="w-fit rounded-4 text-button-sm text-text-link hover:underline">
          {t(showsMore ? 'slot.seeLess' : 'slot.seeMore')}
        </button>
      ) : null}
    </Card>
  );
}

/* ------------------------------------------------------------------ Matching units */

export function MatchPct({ match }: { match: Match }) {
  const t = useT();
  const { fmt } = useLocale();
  if (match.fit.status === 'unavailable' || match.fit.value === null) return null;
  return <AIChip label={t('workspace.matchPct', { pct: fmt.percent(match.fit.value) })} confidence={match.fit.status === 'low_confidence' ? 'low' : 'high'} animate={false} />;
}

export function MatchingCard({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const navigate = useNavigate();
  const matches = useMatches(lead.id);
  const p = pron(lead.gender);
  const fits = matches.data?.matches ?? [];
  const excluded = matches.data?.excluded ?? [];
  return (
    <Card aria-labelledby="matching-title" className="flex flex-col gap-200">
      <div className="flex items-center gap-75">
        <Text as="h2" id="matching-title" variant="title3" className="flex-1">
          {t('workspace.matching')}
        </Text>
        <Link to={`/leads/${lead.id}/matches`} className="rounded-4 text-button-sm text-text-link hover:underline">
          {t('common.seeAll')}
        </Link>
      </div>
      {matches.loading ? (
        <Skeleton className="h-800" />
      ) : matches.error ? (
        <ErrorState bare onRetry={matches.reload} />
      ) : (
        <>
          <div className="flex flex-col gap-100">
            <Text variant="caption5" tone="tertiary">
              {t(`workspace.fits.${p}`, { count: ctx.fmt.number(fits.length) })}
            </Text>
            {fits.length === 0 ? (
              <Text variant="body6" tone="secondary">
                {t('workspace.noMatches')}
              </Text>
            ) : (
              <ul className="flex flex-col gap-100">
                {fits.map((m) => (
                  <li key={m.unit.id} className="flex items-center gap-100">
                    <span className="inline-flex size-control shrink-0 items-center justify-center rounded-8 bg-surface-secondary-subtle">
                      <Icon icon={BuildingsIcon} size={20} tone="subtle" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-25">
                      <Text variant="title4" truncate>
                        {m.project.name[ctx.lang]}
                      </Text>
                      <Facts>
                        <Fact icon={TagIcon} label={t('fact.price')} size="sm">
                          <Bidi>{ctx.fmt.price(m.unit.price)}</Bidi>
                        </Fact>
                        <Fact icon={BedIcon} label={t('fact.bedrooms')} size="sm">
                          {ctx.fmt.number(m.unit.bedrooms)}
                        </Fact>
                        <Fact icon={KeyIcon} label={t('fact.delivery')} size="sm">
                          {m.unit.delivery ? ctx.fmt.year(m.unit.delivery) : t('properties.ready')}
                        </Fact>
                      </Facts>
                    </div>
                    <MatchPct match={m} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {excluded.length ? (
            <div className="flex flex-col gap-100 border-t border-border-primary pt-200">
              <Text variant="caption5" tone="tertiary">
                {t(`workspace.outside.${p}`, { count: ctx.fmt.number(excluded.length) })}
              </Text>
              <ul className="flex flex-col gap-100">
                {excluded.map((m) => (
                  <li key={m.unit.id} className="flex flex-col gap-25">
                    <Text variant="title4">{m.project.name[ctx.lang]}</Text>
                    <span className="flex items-start gap-50">
                      <Icon icon={WarningCircleIcon} size={14} tone="warning" className="mt-25" />
                      <Text variant="caption5" tone="warning">
                        {m.failedFilters.map((f) => failedText(ctx, f)).join(' · ')}
                      </Text>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {fits.length ? (
            <Button icon={WhatsappLogoIcon} full onClick={() => navigate(`/leads/${lead.id}/matches`)}>
              {fits.length === 2 ? t('workspace.sendBoth') : t('workspace.sendN', { count: ctx.fmt.number(fits.length) })}
            </Button>
          ) : null}
        </>
      )}
    </Card>
  );
}

export function AIPanel({ lead }: { lead: Lead }) {
  return (
    <div className="flex flex-col gap-300">
      <ScoreCard lead={lead} />
      <SlotsCard lead={lead} />
      <MatchingCard lead={lead} />
    </div>
  );
}
