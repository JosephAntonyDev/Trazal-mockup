import {useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode} from 'react';
import {CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, X, type LucideIcon} from 'lucide-react';
import {addDays, isDay, parseDay, today} from '../core/dates.ts';
import {dayLong, dayText, monthText} from '../core/format.ts';
import type {Day} from '../core/types.ts';
import {useStore} from '../store.tsx';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {icon?: LucideIcon; tone?: 'primary' | 'plain' | 'quiet' | 'danger'; small?: boolean};
export function Button({icon: Icon, tone = 'plain', small, className, children, type = 'button', ...rest}: ButtonProps) {
  return <button type={type} className={cx('btn', `btn-${tone}`, small && 'btn-small', !children && 'btn-icon', className)} {...rest}>{Icon && <Icon size={small ? 16 : 18} aria-hidden/>}{children && <span>{children}</span>}</button>;
}

// ── Capas flotantes ──────────────────────────────────────────────────────────

/** Ventana pegada a su botón; se cierra sola al hacer clic fuera o con Escape. */
export function usePopover(align: 'start' | 'end' = 'start') {
  const trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), id = useId();
  const [open, setOpen] = useState(false);
  const place = () => {
    if (!trigger.current || !panel.current) return;
    const anchor = trigger.current.getBoundingClientRect(), {offsetWidth: width, offsetHeight: height} = panel.current, edge = 12, gap = 8;
    const left = align === 'end' ? anchor.right - width : anchor.left, below = anchor.bottom + gap;
    panel.current.style.left = `${Math.max(edge, Math.min(left, document.documentElement.clientWidth - width - edge))}px`;
    panel.current.style.top = `${Math.max(edge, below + height <= innerHeight - edge ? below : anchor.top - gap - height)}px`;
  };
  useLayoutEffect(() => {
    if (!open) return;
    place();
    const watcher = new ResizeObserver(place);
    if (panel.current) watcher.observe(panel.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { watcher.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);
  return {
    open, close: () => panel.current?.hidePopover(),
    triggerProps: {ref: trigger, popoverTarget: id, 'aria-expanded': open},
    panelProps: {ref: panel, id, popover: 'auto' as const, onToggle: (event: {newState: string; target: EventTarget; currentTarget: EventTarget}) => { if (event.target === event.currentTarget) setOpen(event.newState === 'open'); }},
  };
}

export function Help({title, children}: {title: string; children: ReactNode}) {
  const {triggerProps, panelProps} = usePopover();
  return <><button type="button" className="help" aria-label={`Ayuda: ${title}`} {...triggerProps}>?</button>
    <div className="popover help-panel" role="note" {...panelProps}><strong>{title}</strong><div>{children}</div></div></>;
}

export function Menu({label, icon: Icon, children, align = 'end', className}: {label: string; icon?: LucideIcon; children: (close: () => void) => ReactNode; align?: 'start' | 'end'; className?: string}) {
  const {triggerProps, panelProps, close, open} = usePopover(align);
  return <><button type="button" className={cx('btn btn-plain', className)} {...triggerProps}>{Icon && <Icon size={18} aria-hidden/>}<span>{label}</span><ChevronDown size={16} aria-hidden/></button>
    <div className="popover menu" {...panelProps}>{open && children(close)}</div></>;
}

export function Dialog({title, help, onClose, children, wide, busy}: {title: string; help?: ReactNode; onClose(): void; children: ReactNode; wide?: boolean; busy?: boolean}) {
  const ref = useRef<HTMLDialogElement>(null), opener = useRef<HTMLElement | null>(null), id = useId();
  useEffect(() => {
    opener.current ??= document.activeElement as HTMLElement | null;
    const dialog = ref.current, root = document.documentElement, width = innerWidth - root.clientWidth;
    dialog?.showModal();
    root.style.overflow = 'hidden';
    root.style.paddingRight = `${width}px`;
    return () => { root.style.overflow = ''; root.style.paddingRight = ''; dialog?.close(); opener.current?.focus?.(); };
  }, []);
  return <dialog ref={ref} className={cx('dialog', wide && 'dialog-wide')} aria-labelledby={id} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id={id}>{title}</h2>{help}<Button icon={X} tone="quiet" aria-label="Cerrar" disabled={busy} onClick={onClose} className="push"/></header>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

export function Toasts() {
  const {toasts, dismiss} = useStore(), ref = useRef<HTMLDivElement>(null);
  // Se vuelve a abrir con cada aviso para quedar encima de cualquier diálogo.
  useEffect(() => { const node = ref.current; if (!node) return; if (node.matches(':popover-open')) node.hidePopover(); if (toasts.length) node.showPopover(); }, [toasts]);
  return <div ref={ref} popover="manual" className="toasts" role="status" aria-live="polite">{toasts.map(toast => <div key={toast.id} className={cx('toast', `toast-${toast.tone}`)}>
    {toast.tone === 'ok' ? <Check size={18} aria-hidden/> : <CircleAlert size={18} aria-hidden/>}<span>{toast.text}</span>
    {toast.action && <button type="button" onClick={() => { toast.action!.run(); dismiss(toast.id); }}>{toast.action.label}</button>}
    <button type="button" aria-label="Cerrar aviso" onClick={() => dismiss(toast.id)}><X size={16}/></button></div>)}</div>;
}

// ── Formularios ──────────────────────────────────────────────────────────────

export function Field({label, required, hint, help, error, children, wide}: {label: string; required?: boolean; hint?: ReactNode; help?: ReactNode; error?: string; children: ReactNode; wide?: boolean}) {
  return <div className={cx('field', wide && 'field-wide')}><label><span className="field-label">{label}{required && <i aria-hidden> *</i>}</span>{children}</label>{help}{error ? <small className="field-error" role="alert">{error}</small> : hint && <small>{hint}</small>}</div>;
}

export function NumberInput({value, onChange, ...rest}: {value: string; onChange(value: string): void; placeholder?: string; required?: boolean; suffix?: string; id?: string; 'aria-label'?: string; autoFocus?: boolean}) {
  const {suffix, ...input} = rest;
  return <span className={cx('number', suffix && 'number-suffix')}><input inputMode="decimal" autoComplete="off" value={value} onChange={event => { const next = event.target.value.replace(/[$\s,]/g, ''); if (/^\d*\.?\d*$/.test(next)) onChange(next); }} {...input}/>{suffix && <em>{suffix}</em>}</span>;
}
export const toNumber = (text: string) => text.trim() === '' || text === '.' ? NaN : Number(text);

/** Fecha escrita o elegida. Los días fuera de rango se ven, pero atenuados, y explican por qué no se pueden usar. */
export function DateField({label, value, onChange, min, max, reason, required, hint, compact}: {label: string; value: Day | ''; onChange(day: Day): void; min?: Day; max?: Day; reason?: string; required?: boolean; hint?: ReactNode; compact?: boolean}) {
  const {toast} = useStore(), {open, close, triggerProps, panelProps} = usePopover('end');
  const [draft, setDraft] = useState<string | null>(null), [month, setMonth] = useState('');
  const base = isDay(value) ? value : min && min > today() ? min : max && max < today() ? max : today();
  const shown = month || base.slice(0, 7), first = `${shown}-01`;
  const lead = (new Date(`${first}T12:00:00`).getDay() + 6) % 7, days = Array.from({length: 42}, (_, index) => addDays(first, index - lead));
  const blocked = (day: Day) => !!(min && day < min || max && day > max);
  const range = min && max ? min === max ? `Solo disponible: ${dayText(min)}` : `Disponible del ${dayText(min)} al ${dayText(max)}` : min ? `Disponible desde el ${dayText(min)}` : max ? `Disponible hasta el ${dayText(max)}` : '';
  const pick = (day: Day): boolean => {
    if (blocked(day)) { toast(`El ${dayText(day)} no se puede elegir. ${reason ? `${reason} ` : ''}${range}.`, 'warn'); return false; }
    onChange(day);
    return true;
  };
  const move = (step: number) => { const next = new Date(`${first}T12:00:00`); next.setMonth(next.getMonth() + step); setMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`); };
  const commit = () => {
    if (draft === null) return;
    const day = parseDay(draft);
    if (day) pick(day); else if (draft.trim()) toast('Escribe la fecha como día/mes/año, por ejemplo 15/03/2027.', 'warn');
    setDraft(null);
  };
  return <div className={cx('field date-field', compact && 'date-compact')}><label><span className="field-label">{label}{required && <i aria-hidden> *</i>}</span>
    <input value={draft ?? (value ? dayText(value) : '')} placeholder="dd/mm/aaaa" inputMode="numeric" autoComplete="off" onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter' && draft !== null) { event.preventDefault(); commit(); } }}/></label>
    <button type="button" className="date-open" aria-label={`Abrir calendario: ${label}`} {...triggerProps} onClick={() => setMonth('')}><CalendarDays size={18} aria-hidden/></button>
    {hint && <small>{hint}</small>}
    <div className="popover calendar" {...panelProps}>{open && <><header><button type="button" aria-label="Mes anterior" onClick={() => move(-1)}><ChevronLeft size={18}/></button><strong aria-live="polite">{monthText(first)}</strong><button type="button" aria-label="Mes siguiente" onClick={() => move(1)}><ChevronRight size={18}/></button></header>
      <div className="calendar-grid">{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((name, index) => <span key={index} aria-hidden>{name}</span>)}
        {days.map(day => <button type="button" key={day} aria-label={dayLong(day)} aria-pressed={day === value} aria-disabled={blocked(day)} className={cx(day.slice(0, 7) !== shown && 'other', blocked(day) && 'blocked', day === today() && 'today')} onClick={() => { if (pick(day)) { setDraft(null); close(); } }}>{Number(day.slice(8))}</button>)}</div>
      {range && <footer>{range}</footer>}</>}</div>
  </div>;
}

export function Tabs<T extends string>({value, onChange, items, label}: {value: T; onChange(value: NoInfer<T>): void; items: {id: NoInfer<T>; label: string; count?: number}[]; label: string}) {
  return <div className="tabs" role="tablist" aria-label={label}>{items.map(item => <button key={item.id} type="button" role="tab" aria-selected={item.id === value} onClick={() => onChange(item.id)}>{item.label}{item.count !== undefined && <span>{item.count}</span>}</button>)}</div>;
}
export function Chips<T extends string>({value, onChange, items, label}: {value: T; onChange(value: NoInfer<T>): void; items: {id: NoInfer<T>; label: string; count?: number}[]; label: string}) {
  return <div className="chips" role="group" aria-label={label}>{items.map(item => <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}>{item.label}{item.count !== undefined && <span>{item.count}</span>}</button>)}</div>;
}

export function Empty({icon: Icon, title, children, actions}: {icon: LucideIcon; title: string; children?: ReactNode; actions?: ReactNode}) {
  return <div className="empty"><Icon size={30} strokeWidth={1.6} aria-hidden/><h3>{title}</h3>{children && <p>{children}</p>}{actions && <div className="row">{actions}</div>}</div>;
}
export function PageHead({title, help, lead, actions}: {title: string; help?: ReactNode; lead?: ReactNode; actions?: ReactNode}) {
  return <header className="page-head"><div><h1>{title}{help}</h1>{lead && <p>{lead}</p>}</div>{actions && <div className="row">{actions}</div>}</header>;
}
/** Ejecutado en verde y la marca de lo programado en azul. */
export function PlanBar({executed, planned, label}: {executed: number; planned: number | null; label: string}) {
  return <div className="plan-bar" role="img" aria-label={label}><i style={{width: `${executed}%`}}/>{planned !== null && <b style={{left: `${planned}%`}}/>}</div>;
}
export function useErrorText() {
  const [error, setError] = useState('');
  return {error, setError, attempt: (action: () => void) => { try { action(); setError(''); return true; } catch (problem) { setError((problem as Error).message); return false; } }};
}
export const FormError = ({children}: {children: string}) => children ? <p className="form-error" role="alert"><CircleAlert size={18} aria-hidden/>{children}</p> : null;

export function download(content: Blob | Uint8Array, name: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content as BlobPart], {type})), link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
