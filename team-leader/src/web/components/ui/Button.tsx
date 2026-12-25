import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { CircleNotchIcon } from '@phosphor-icons/react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../../lib/cn';
import { DirIcon, Icon } from '../primitives/Icon';

export type ButtonType = 'primary' | 'secondary' | 'tertiary' | 'error' | 'warning';
export type ButtonSize = 'md' | 'sm';

const typeClass: Record<ButtonType, string> = {
  primary:
    'bg-action-primary text-text-inverted hover:bg-action-primary-hover active:bg-action-primary-click disabled:bg-action-primary-disabled disabled:text-text-inverted',
  secondary:
    'bg-action-secondary text-text-primary border border-border-primary hover:bg-action-secondary-hover active:bg-surface-tertiary disabled:text-text-primary-disabled disabled:bg-action-secondary',
  tertiary: 'bg-transparent text-text-link hover:bg-surface-primary-hover active:bg-surface-secondary-subtle disabled:text-text-primary-disabled disabled:bg-transparent',
  error: 'bg-action-error text-text-inverted hover:opacity-90 active:opacity-80 disabled:opacity-50',
  warning: 'bg-action-warning text-text-inverted hover:opacity-90 active:opacity-80 disabled:opacity-50',
};

const sizeClass: Record<ButtonSize, string> = {
  md: 'px-100 py-75 text-button-md gap-75',
  sm: 'px-100 py-50 text-button-sm gap-75',
};

const buttonClass = (type: ButtonType = 'secondary', size: ButtonSize = 'md', full = false) =>
  cn(
    'inline-flex items-center justify-center rounded-8 whitespace-nowrap select-none transition-colors duration-200 ease-brand disabled:cursor-not-allowed',
    typeClass[type],
    sizeClass[size],
    full && 'w-full',
  );

interface CommonProps {
  variant?: ButtonType;
  size?: ButtonSize;
  icon?: PhosphorIcon;
  /** Mirror the leading icon in RTL (arrows, send). */
  iconDirectional?: boolean;
  trailingIcon?: PhosphorIcon;
  loading?: boolean;
  full?: boolean;
  children: ReactNode;
}

type ButtonProps = CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

function Inner({ icon, iconDirectional, trailingIcon, loading, size = 'md', children }: Omit<CommonProps, 'variant' | 'full'>) {
  const iconSize = size === 'md' ? 20 : 16;
  const Lead = iconDirectional ? DirIcon : Icon;
  return (
    <>
      {loading ? <Icon icon={CircleNotchIcon} size={iconSize} tone="inherit" className="animate-spin" /> : icon ? <Lead icon={icon} size={iconSize} tone="inherit" /> : null}
      <span>{children}</span>
      {trailingIcon ? <DirIcon icon={trailingIcon} size={iconSize} tone="inherit" /> : null}
    </>
  );
}

/** Primary is for the one main action per view. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconDirectional, trailingIcon, loading, full, className, children, type = 'button', disabled, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cn(buttonClass(variant, size, full), className)} {...rest}>
      <Inner icon={icon} iconDirectional={iconDirectional} trailingIcon={trailingIcon} loading={loading} size={size}>
        {children}
      </Inner>
    </button>
  );
});

interface LinkButtonProps extends CommonProps {
  to: string;
  className?: string;
  state?: unknown;
  'aria-label'?: string;
}

export function LinkButton({ to, variant = 'secondary', size = 'md', icon, iconDirectional, trailingIcon, full, className, children, state, ...rest }: LinkButtonProps) {
  return (
    <Link to={to} state={state} className={cn(buttonClass(variant, size, full), className)} {...rest}>
      <Inner icon={icon} iconDirectional={iconDirectional} trailingIcon={trailingIcon} size={size}>
        {children}
      </Inner>
    </Link>
  );
}
