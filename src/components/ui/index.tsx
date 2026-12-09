import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Info,
  Minus,
  Plus,
  X,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { useT } from '../../i18n';

/* ---------------------------------------------------------------
   Shared UI kit. Keep this small: reuse → adapt → create.
   Documented in DESIGN.md.
---------------------------------------------------------------- */

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------- Buttons ---------- */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-brand-on hover:brightness-110',
  secondary: 'bg-surface-2 text-ink hover:brightness-95 dark:hover:brightness-125',
  ghost: 'bg-transparent text-brand-ink hover:bg-brand-soft',
  danger: 'bg-danger-soft text-danger hover:brightness-95',
  success: 'bg-success text-bg hover:brightness-110',
};
const BUTTON_SIZE: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3 text-sm',
  md: 'min-h-11 px-4 text-[0.9375rem]',
  lg: 'min-h-12 px-5 text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  block?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  block,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-control font-semibold disabled:opacity-45',
        BUTTON_VARIANT[variant],
        BUTTON_SIZE[size],
        block && 'w-full',
        className
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  tone = 'default',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone?: 'default' | 'brand' | 'danger';
}) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        'press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control disabled:opacity-40',
        tone === 'default' && 'bg-surface-2 text-ink-2 hover:text-ink',
        tone === 'brand' && 'bg-brand-soft text-brand-ink',
        tone === 'danger' && 'bg-danger-soft text-danger',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------- Surfaces ---------- */
export function Card({
  children,
  className,
  inset,
  as: Tag = 'div',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  inset?: boolean;
  as?: 'div' | 'section' | 'article' | 'li';
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cx(
        'rounded-card',
        inset ? 'bg-surface-2' : 'bg-surface border border-line',
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('space-y-2', className)}>
      {(title || action) && (
        <div className="flex min-h-6 items-center justify-between gap-3 px-1">
          {title && <h2 className="text-sm font-semibold text-ink-2">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-1 pt-1">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

/* ---------- Lists ---------- */
export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'divide-y divide-line overflow-hidden rounded-card border border-line bg-surface',
        className
      )}
    >
      {children}
    </div>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  trailing,
  onClick,
  chevron,
  tone,
  className,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  tone?: 'danger';
  className?: string;
  children?: ReactNode;
}) {
  const body = (
    <>
      {icon && (
        <span
          className={cx(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-ink-2'
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className={cx('block text-[0.9375rem] font-medium', tone === 'danger' && 'text-danger')}>
          {title}
        </span>
        {subtitle && <span className="mt-0.5 block text-sm text-ink-2">{subtitle}</span>}
        {children}
      </span>
      {trailing && <span className="shrink-0 text-sm text-ink-2">{trailing}</span>}
      {(chevron ?? Boolean(onClick)) && <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />}
    </>
  );
  const base = 'flex min-h-14 w-full items-center gap-3 px-4 py-3';
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(base, 'press hover:bg-surface-2', className)}>
      {body}
    </button>
  ) : (
    <div className={cx(base, className)}>{body}</div>
  );
}

/* ---------- Selection ---------- */
export function Chip({
  selected,
  onClick,
  children,
  className,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'press inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium',
        selected
          ? 'border-brand bg-brand-soft text-brand-ink'
          : 'border-line bg-surface text-ink-2 hover:text-ink',
        className
      )}
    >
      {selected && <Check className="h-3.5 w-3.5" aria-hidden />}
      {children}
    </button>
  );
}

export function ChipRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5', className)}>
      {children}
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx('flex gap-1 rounded-control bg-surface-2 p-1', className)}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={cx(
              'press min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold',
              selected ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Status ---------- */
type Tone = 'neutral' | 'brand' | 'success' | 'warn' | 'danger';
const TONE: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  brand: 'bg-brand-soft text-brand-ink',
  success: 'bg-success-soft text-success',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
};

/** Always pairs an icon or text with colour so status is never colour-only. */
export function StatusBadge({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
        TONE[tone]
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export function Notice({
  tone = 'neutral',
  title,
  children,
  action,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === 'danger' ? XCircle : tone === 'warn' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div role={tone === 'danger' ? 'alert' : 'note'} className={cx('flex gap-3 rounded-card p-3.5 text-sm', TONE[tone])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink-2">{children}</div>}
        {action}
      </div>
    </div>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="h-1.5 overflow-hidden rounded-full bg-surface-2"
    >
      <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ---------- Stat ---------- */
export function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="mt-0.5 text-xl font-bold tabular-nums">
        <span className="nowrap-unit">
          {value}
          {unit && <span className="ml-1 text-sm font-medium text-ink-2">{unit}</span>}
        </span>
      </div>
      {hint && <div className="mt-0.5 text-xs text-ink-3">{hint}</div>}
    </div>
  );
}

/* ---------- Empty / loading ---------- */
export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && (
        <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-ink-2">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      {body && <p className="max-w-xs text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-lg bg-surface-2', className)} aria-hidden />;
}

/* ---------- Form controls ---------- */
const FIELD =
  'w-full min-h-11 rounded-control border border-line bg-surface-2 px-3 text-ink placeholder:text-ink-3 disabled:opacity-50';

export function Field({
  label,
  hint,
  children,
  htmlFor,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...rest }, ref) => <input ref={ref} className={cx(FIELD, className)} {...rest} />
);
Input.displayName = 'Input';

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(FIELD, 'pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(FIELD, 'min-h-20 py-2.5', className)} {...rest} />;
}

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  const { t } = useT();
  return (
    <div className="relative">
      <Input
        type="search"
        inputMode="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pr-11"
      />
      {value && (
        <button
          type="button"
          aria-label={t('common.clearFilters')}
          onClick={() => onChange('')}
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-3"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Numeric input with – / + buttons. Value is controlled; empty string allowed while typing. */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max,
  label,
  decimal,
  unit,
  className,
  size = 'md',
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  label: string;
  decimal?: boolean;
  unit?: string;
  className?: string;
  size?: 'md' | 'lg';
}) {
  const clamp = (n: number) => {
    let v = Math.max(min, n);
    if (max !== undefined) v = Math.min(max, v);
    return Math.round(v * 1000) / 1000;
  };
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(value);
  const h = size === 'lg' ? 'h-12' : 'h-11';
  return (
    <div className={cx('flex items-stretch overflow-hidden rounded-control border border-line bg-surface-2', h, className)}>
      <button
        type="button"
        aria-label={`${label} −`}
        onClick={() => onChange(clamp(value - step))}
        disabled={value <= min}
        className="press flex w-10 shrink-0 items-center justify-center text-ink-2 hover:bg-surface disabled:opacity-30"
      >
        <Minus className="h-4 w-4" />
      </button>
      <div className="relative min-w-0 flex-1">
        <input
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          aria-label={unit ? `${label} (${unit})` : label}
          value={shown}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const raw = e.target.value.replace(',', '.');
            if (raw !== '' && !/^\d*\.?\d*$/.test(raw)) return;
            setText(raw);
            if (raw !== '' && raw !== '.') onChange(clamp(Number(raw)));
          }}
          onBlur={() => setText(null)}
          className="h-full w-full bg-transparent px-1 text-center text-lg font-bold tabular-nums focus:outline-none"
        />
      </div>
      <button
        type="button"
        aria-label={`${label} +`}
        onClick={() => onChange(clamp(value + step))}
        disabled={max !== undefined && value >= max}
        className="press flex w-10 shrink-0 items-center justify-center text-ink-2 hover:bg-surface disabled:opacity-30"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/* ---------- Contextual info ---------- */
export function InfoTip({ label, children }: { label?: string; children: ReactNode }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-8 items-center gap-1.5 text-ink-2 hover:text-ink"
      >
        <Info className="h-4 w-4" aria-hidden />
        {label ?? t('common.moreInfo')}
      </button>
      {open && (
        <div id={id} className="anim-fade mt-1 rounded-control bg-surface-2 p-3 text-ink-2">
          {children}
        </div>
      )}
    </div>
  );
}

/* ---------- Sheet (modal / bottom sheet) ---------- */
const FOCUSABLE =
  'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';
let openSheetCount = 0;

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  headerAction,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  headerAction?: ReactNode;
}) {
  const { t } = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const previouslyFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    openSheetCount += 1;
    if (openSheetCount === 1) {
      document.body.style.overflow = 'hidden';
    }
    const focusFirst = window.setTimeout(() => {
      const el = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ??
        panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      el?.focus();
    }, 0);
    return () => {
      window.clearTimeout(focusFirst);
      openSheetCount = Math.max(0, openSheetCount - 1);
      if (openSheetCount === 0) {
        document.body.style.overflow = '';
      }
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Tab' && panelRef.current) {
        const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (n) => n.offsetParent !== null
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    },
    [onClose]
  );

  if (!open) return null;
  const width = size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-xl';

  return createPortal(
    <div
      className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx(
          'anim-sheet flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl',
          width
        )}
        style={{ backgroundColor: 'var(--surface)' }}
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id={titleId} className="min-w-0 flex-1 text-lg font-bold">
            {title}
          </h2>
          {headerAction}
          <IconButton label={t('common.close')} onClick={onClose} className="-mr-2">
            <X className="h-5 w-5" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && (
          <div className="safe-bottom border-t border-line bg-surface px-5 pt-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  tone = 'danger',
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: ReactNode;
  body?: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const { t } = useT();
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <div className="flex flex-col-reverse gap-2 pb-1 sm:flex-row sm:justify-end">
          <Button onClick={onCancel} data-autofocus>
            {t('common.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {body && <p className="text-sm text-ink-2">{body}</p>}
      {children}
    </Sheet>
  );
}

/* ---------- Toasts (module-level so any code can call toast()) ---------- */
type ToastItem = { id: number; message: string; tone: 'success' | 'error' | 'info' };
let toastId = 0;
const listeners = new Set<(t: ToastItem) => void>();

export function toast(message: string, tone: ToastItem['tone'] = 'success') {
  const item = { id: ++toastId, message, tone };
  listeners.forEach((l) => l(item));
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const l = (item: ToastItem) => {
      setItems((prev) => [...prev.slice(-2), item]);
      window.setTimeout(() => setItems((prev) => prev.filter((p) => p.id !== item.id)), 3200);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
      style={{ bottom: 'calc(var(--nav-h) + var(--mini-h) + env(safe-area-inset-bottom) + 0.75rem)' }}
    >
      {items.map((i) => (
        <div
          key={i.id}
          className={cx(
            'anim-sheet pointer-events-auto flex max-w-sm items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium shadow-lg',
            i.tone === 'error' ? 'bg-danger text-bg' : 'bg-ink text-bg'
          )}
        >
          {i.tone === 'error' ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {i.message}
        </div>
      ))}
    </div>
  );
}
