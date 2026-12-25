import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react';
import { size as sizes } from '@/core/theme/scale';
import { useLocale } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';

export type IconTone =
  | 'default'
  | 'secondary'
  | 'subtle'
  | 'inverted'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'ai'
  | 'hot'
  | 'warm'
  | 'cold'
  | 'action'
  | 'link'
  | 'inherit';

const toneClass: Record<IconTone, string> = {
  default: 'text-icon-default',
  secondary: 'text-icon-secondary',
  subtle: 'text-icon-subtle',
  inverted: 'text-icon-inverted',
  info: 'text-icon-info',
  success: 'text-icon-success',
  warning: 'text-icon-warning',
  error: 'text-icon-error',
  ai: 'text-ai-primary',
  hot: 'text-lead-hot',
  warm: 'text-lead-warm',
  cold: 'text-lead-cold',
  action: 'text-action-primary',
  link: 'text-text-link',
  inherit: '',
};

export type IconSize = 14 | 16 | 18 | 20 | 22;
const sizeValue: Record<IconSize, number> = { 14: sizes.icon14, 16: sizes.icon16, 18: sizes.icon18, 20: sizes.icon20, 22: sizes.icon22 };

interface IconProps {
  icon: PhosphorIcon;
  size?: IconSize;
  tone?: IconTone;
  weight?: IconWeight;
  className?: string;
  /** Accessible name. Omit for decorative icons (hidden from screen readers). */
  label?: string;
}

/** Phosphor icon with token colors. One stroke weight ("regular") across the app. */
export function Icon({ icon: Glyph, size = 20, tone = 'default', weight = 'regular', className, label }: IconProps) {
  return (
    <Glyph
      size={sizeValue[size]}
      weight={weight}
      className={cn('shrink-0', toneClass[tone], className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
    />
  );
}

/** Directional icon (carets, arrows, send): mirrored in right-to-left layouts. */
export function DirIcon(props: IconProps) {
  const { isRtl } = useLocale();
  return <Icon {...props} className={cn(isRtl && '-scale-x-100', props.className)} />;
}
