import { CheckIcon } from '@phosphor-icons/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

/* ------------------------------------------------------------------ Toggle */

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  helper?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Toggle({ checked, onChange, label, helper, disabled, className }: ToggleProps) {
  const id = useId();
  const helperId = useId();
  return (
    <div className={cn('flex items-center gap-100', className)}>
      <div className="flex min-w-0 flex-1 flex-col">
        <label htmlFor={id} className="text-title4 text-text-primary">
          {label}
        </label>
        {helper ? (
          <Text id={helperId} variant="caption5" tone="tertiary">
            {helper}
          </Text>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={helper ? helperId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-toggle-h w-toggle-w shrink-0 items-center rounded-full p-25 transition-colors duration-200 ease-brand disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-action-primary hover:bg-action-primary-hover' : 'bg-surface-tertiary hover:bg-border-tertiary',
        )}
      >
        <span className={cn('size-icon16 rounded-full bg-surface-secondary shadow-sm transition-transform duration-200 ease-brand', checked ? 'translate-x-200 rtl:-translate-x-200' : '')} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ Checkbox */

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  /** Visually hide the label (still read by screen readers). */
  hideLabel?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({ checked, onChange, label, hideLabel, disabled, className }: CheckboxProps) {
  const id = useId();
  return (
    <span className={cn('inline-flex items-center gap-75', className)}>
      <span className="relative inline-flex size-icon18">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className={cn(
            'peer size-icon18 shrink-0 appearance-none rounded-4 border-2 transition-colors duration-200 ease-brand disabled:cursor-not-allowed disabled:opacity-50',
            checked ? 'border-action-primary bg-action-primary hover:bg-action-primary-hover' : 'border-border-tertiary bg-surface-secondary hover:border-icon-subtle',
          )}
        />
        {checked ? <Icon icon={CheckIcon} size={14} tone="inverted" weight="bold" className="pointer-events-none absolute inset-0 m-auto" /> : null}
      </span>
      <label htmlFor={id} className={cn('text-body6 text-text-primary', hideLabel && 'sr-only')}>
        {label}
      </label>
    </span>
  );
}

/* ------------------------------------------------------------------ Segmented control */

interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Sets `lang` on the option (for "العربية" inside an English UI). */
  lang?: string;
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  label: string;
  size?: 'md' | 'sm';
  className?: string;
}

export function SegmentedControl<T extends string>({ value, onChange, options, label, size = 'md', className }: SegmentedProps<T>) {
  const { isRtl } = useLocale();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const forward = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const back = isRtl ? 'ArrowRight' : 'ArrowLeft';
    let next = index;
    if (e.key === forward) next = (index + 1) % options.length;
    else if (e.key === back) next = (index - 1 + options.length) % options.length;
    else return;
    e.preventDefault();
    const option = options[next];
    if (option) {
      onChange(option.value);
      refs.current[next]?.focus();
    }
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-8 bg-surface-secondary-subtle p-25', className)}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            lang={option.lang}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              'inline-flex items-center gap-50 rounded-6 transition-colors duration-200 ease-brand',
              size === 'md' ? 'px-100 py-50 text-button-sm' : 'px-75 py-25 text-button-xsm',
              selected ? 'bg-surface-secondary text-text-primary shadow-sm' : 'text-text-link hover:bg-surface-primary-hover',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Chips */

interface ChipProps {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  icon?: ReactNode;
  /** filter = black pill when selected (Leads quick filters); option = terracotta outline (call outcome). */
  variant?: 'filter' | 'option';
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Chip({ selected, onClick, children, icon, variant = 'filter', disabled, className, ariaLabel }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-50 rounded-full border px-100 py-50 text-caption1 whitespace-nowrap transition-colors duration-200 ease-brand disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'filter' &&
          (selected ? 'border-surface-inverted bg-surface-inverted text-text-inverted' : 'border-border-primary bg-surface-secondary-subtle text-text-secondary hover:bg-surface-primary-hover'),
        variant === 'option' &&
          (selected ? 'border-border-action-primary bg-surface-primary-selected text-text-info' : 'border-border-primary bg-surface-secondary text-text-primary hover:bg-surface-primary-hover'),
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}
