import type { AriaAttributes, ElementType, ReactNode } from 'react';
import type { TextVariant } from '@/core/theme/scale';
import { cn } from '../../lib/cn';

/** Text style -> Tailwind class generated from core/theme/scale.ts (size, line height, weight). */
const variantClass: Record<TextVariant, string> = {
  heading1: 'text-heading1',
  heading2: 'text-heading2',
  heading3: 'text-heading3',
  heading4: 'text-heading4',
  heading5: 'text-heading5',
  heading6: 'text-heading6',
  title1: 'text-title1',
  title2: 'text-title2',
  title3: 'text-title3',
  title4: 'text-title4',
  title5: 'text-title5',
  body1: 'text-body1',
  body2: 'text-body2',
  body3: 'text-body3',
  body4: 'text-body4',
  body5: 'text-body5',
  body6: 'text-body6',
  buttonLg: 'text-button-lg',
  buttonMd: 'text-button-md',
  buttonSm: 'text-button-sm',
  buttonXsm: 'text-button-xsm',
  caption1: 'text-caption1',
  caption2: 'text-caption2',
  caption3: 'text-caption3',
  caption4: 'text-caption4',
  caption5: 'text-caption5',
};

export type TextTone = 'primary' | 'secondary' | 'tertiary' | 'disabled' | 'inverted' | 'link' | 'info' | 'success' | 'warning' | 'error' | 'ai' | 'hot' | 'warm' | 'cold' | 'inherit';

const toneClass: Record<TextTone, string> = {
  primary: 'text-text-primary',
  secondary: 'text-text-secondary',
  tertiary: 'text-text-tertiary',
  disabled: 'text-text-primary-disabled',
  inverted: 'text-text-inverted',
  link: 'text-text-link',
  info: 'text-text-info',
  success: 'text-text-success',
  warning: 'text-text-warning',
  error: 'text-text-error',
  ai: 'text-ai-primary',
  hot: 'text-lead-hot',
  warm: 'text-lead-warm',
  cold: 'text-lead-cold',
  inherit: '',
};


interface TextProps extends Pick<AriaAttributes, 'aria-current' | 'aria-hidden' | 'aria-label' | 'aria-live'> {
  role?: string;
  variant?: TextVariant;
  tone?: TextTone;
  as?: ElementType;
  className?: string;
  children?: ReactNode;
  id?: string;
  /** "auto" lets mixed Arabic/English/Arabizi content align by its own direction. */
  dir?: 'auto' | 'ltr' | 'rtl';
  truncate?: boolean;
  title?: string;
}

/** The only way to render text with a size. No loose font sizes anywhere else. */
export function Text({ variant = 'body6', tone = 'primary', as: Tag = 'span', className, children, id, dir, truncate, title, ...aria }: TextProps) {
  return (
    <Tag id={id} dir={dir} title={title} {...aria} className={cn(variantClass[variant], toneClass[tone], truncate && 'truncate', className)}>
      {children}
    </Tag>
  );
}
