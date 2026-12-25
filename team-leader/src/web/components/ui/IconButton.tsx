import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { DirIcon, Icon, type IconTone } from '../primitives/Icon';
import { Tooltip } from './Tooltip';

type Variant = 'plain' | 'outline' | 'primary' | 'ai';

const variantClass: Record<Variant, string> = {
  plain: 'bg-transparent hover:bg-surface-primary-hover active:bg-surface-secondary-subtle text-icon-default',
  outline: 'bg-surface-secondary border border-border-primary hover:bg-action-secondary-hover active:bg-surface-tertiary text-icon-default',
  primary: 'bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-click text-icon-inverted disabled:bg-action-primary-disabled',
  ai: 'bg-ai-primary hover:opacity-90 active:opacity-80 text-ai-on-primary',
};

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: PhosphorIcon;
  /** Accessible name; also shown as the tooltip. */
  label: string;
  variant?: Variant;
  shape?: 'circle' | 'square';
  size?: 'md' | 'sm';
  directional?: boolean;
  weight?: IconWeight;
  tone?: IconTone;
  tooltip?: ReactNode | false;
  iconClassName?: string;
}

/** Icon-only button. Always labelled, always with a tooltip on web. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, variant = 'plain', shape = 'circle', size = 'md', directional, weight, tone = 'inherit', tooltip, className, iconClassName, type = 'button', ...rest },
  ref,
) {
  const Glyph = directional ? DirIcon : Icon;
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex items-center justify-center transition-colors duration-200 ease-brand disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'size-control' : 'size-avatar-sm',
        shape === 'circle' ? 'rounded-full' : 'rounded-8',
        variantClass[variant],
        className,
      )}
      {...rest}
    >
      <Glyph icon={icon} size={size === 'md' ? 20 : 18} tone={tone} weight={weight} className={iconClassName} />
    </button>
  );
  if (tooltip === false) return button;
  return <Tooltip content={tooltip ?? label}>{button}</Tooltip>;
});
