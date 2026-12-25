import { CaretDownIcon, CheckIcon, XIcon } from '@phosphor-icons/react';
import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { MenuItem, Popover } from './Popover';

interface FilterMenuProps<T extends string | number> {
  label: string;
  /** Shown on the button when a value is picked. */
  valueLabel?: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T | undefined) => void;
  anyLabel?: string;
  icon?: PhosphorIcon;
  /** Highlight the button as an applied filter (terracotta, like Figma's lead-context filters). */
  emphasis?: boolean;
}

/** Dropdown filter button with a checked list. */
export function FilterMenu<T extends string | number>({ label, valueLabel, value, options, onChange, anyLabel, icon = CaretDownIcon, emphasis }: FilterMenuProps<T>) {
  const active = value !== undefined;
  return (
    <Popover
      role="menu"
      label={label}
      panelClassName="max-h-chart overflow-y-auto"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className={cn(
            'inline-flex items-center gap-50 rounded-8 border px-100 py-50 text-button-sm whitespace-nowrap transition-colors duration-200',
            active || emphasis ? 'border-border-tertiary bg-surface-secondary text-text-primary' : 'border-border-primary bg-surface-secondary text-text-primary hover:bg-action-secondary-hover',
          )}
        >
          <Icon icon={icon} size={16} tone="secondary" />
          {active && valueLabel ? valueLabel : label}
        </button>
      )}
    >
      {(close) => (
        <>
          {anyLabel ? (
            <MenuItem
              selected={!active}
              icon={!active ? <Icon icon={CheckIcon} size={16} tone="info" /> : <span className="size-icon16" />}
              onSelect={() => {
                close();
                onChange(undefined);
              }}
            >
              {anyLabel}
            </MenuItem>
          ) : null}
          {options.map((o) => (
            <MenuItem
              key={String(o.value)}
              selected={o.value === value}
              icon={o.value === value ? <Icon icon={CheckIcon} size={16} tone="info" /> : <span className="size-icon16" />}
              onSelect={() => {
                close();
                onChange(o.value);
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

/** Removable chip for an applied filter. */
export function AppliedFilter({ label, onRemove, removeLabel }: { label: string; onRemove: () => void; removeLabel: string }) {
  return (
    <span className="inline-flex items-center gap-50 rounded-full bg-surface-primary-selected px-100 py-50 text-caption1 text-text-info">
      {label}
      <button type="button" aria-label={removeLabel} onClick={onRemove} className="rounded-full p-25 hover:bg-surface-secondary">
        <Icon icon={XIcon} size={14} tone="info" />
      </button>
    </span>
  );
}
