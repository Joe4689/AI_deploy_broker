import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { CaretDownIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

interface FieldShellProps {
  label?: ReactNode;
  helper?: ReactNode;
  /** Says what failed and how to fix it. */
  error?: ReactNode;
  children: (ids: { inputId: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
  className?: string;
}

export function Field({ label, helper, error, children, className }: FieldShellProps) {
  const inputId = useId();
  const helperId = useId();
  const describedBy = error || helper ? helperId : undefined;
  return (
    <div className={cn('flex flex-col gap-50', className)}>
      {label ? (
        <label htmlFor={inputId} className="text-title4 text-text-primary">
          {label}
        </label>
      ) : null}
      {children({ inputId, describedBy, invalid: Boolean(error) })}
      {error ? (
        <span id={helperId} className="flex items-start gap-50">
          <Icon icon={WarningCircleIcon} size={16} tone="error" className="mt-25" />
          <Text variant="caption5" tone="error">
            {error}
          </Text>
        </span>
      ) : helper ? (
        <Text id={helperId} variant="caption5" tone="tertiary">
          {helper}
        </Text>
      ) : null}
    </div>
  );
}

const controlClass = (invalid: boolean) =>
  cn(
    'w-full rounded-8 border bg-surface-secondary px-100 py-75 text-body6 text-text-primary placeholder:text-text-tertiary transition-colors duration-150',
    'hover:border-border-tertiary focus:border-border-action-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2',
    'disabled:cursor-not-allowed disabled:bg-surface-secondary-subtle disabled:text-text-primary-disabled',
    invalid ? 'border-border-error' : 'border-border-primary',
  );

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; helper?: ReactNode; error?: ReactNode; fieldClassName?: string };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, helper, error, className, fieldClassName, ...rest }, ref) {
  return (
    <Field label={label} helper={helper} error={error} className={fieldClassName}>
      {({ inputId, describedBy, invalid }) => <input ref={ref} id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(controlClass(invalid), className)} {...rest} />}
    </Field>
  );
});

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; helper?: ReactNode; error?: ReactNode; fieldClassName?: string };

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea({ label, helper, error, className, fieldClassName, ...rest }, ref) {
  return (
    <Field label={label} helper={helper} error={error} className={fieldClassName}>
      {({ inputId, describedBy, invalid }) => (
        <textarea ref={ref} id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(controlClass(invalid), 'resize-y', className)} {...rest} />
      )}
    </Field>
  );
});

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label?: ReactNode; helper?: ReactNode; error?: ReactNode; fieldClassName?: string; leading?: ReactNode };

/** Native select (best keyboard and screen-reader support), styled with tokens. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ label, helper, error, className, fieldClassName, children, leading, ...rest }, ref) {
  return (
    <Field label={label} helper={helper} error={error} className={fieldClassName}>
      {({ inputId, describedBy, invalid }) => (
        <span className="relative flex items-center">
          {leading ? <span className="pointer-events-none absolute start-100 flex">{leading}</span> : null}
          <select ref={ref} id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(controlClass(invalid), 'appearance-none pe-500', leading ? 'ps-500' : '', className)} {...rest}>
            {children}
          </select>
          <Icon icon={CaretDownIcon} size={16} tone="secondary" className="pointer-events-none absolute end-100" />
        </span>
      )}
    </Field>
  );
});
