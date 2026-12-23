import {useState, type ReactNode} from 'react';
import {ArrowRight, Check, CircleCheckBig, Clock3, Lock, LockOpen, TrendingUp, TriangleAlert, type LucideIcon} from 'lucide-react';
import {plural} from '../core/format.ts';
import {distributePending, freezeBlockers, freezeProject, STATUS_LABEL, type ConceptStatus} from '../core/project.ts';
import type {Tone} from '../core/reading.ts';
import type {Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {Button, Dialog, Empty, FormError, useErrorText} from './kit.tsx';

const ICONS: Record<ConceptStatus, LucideIcon> = {late: TriangleAlert, onTime: Check, ahead: TrendingUp, pending: Clock3, done: CircleCheckBig};
export function StatusBadge({status, label}: {status: ConceptStatus; label?: string}) {
  const Icon = ICONS[status];
  return <span className={`badge badge-${status}`}><Icon size={14} aria-hidden/>{label ?? STATUS_LABEL[status]}</span>;
}
export const toneStatus = (tone: Tone): ConceptStatus => tone === 'idle' ? 'pending' : tone;

/** Muestra las listas largas por partes para que la página siga ligera. */
export function useMore<T>(items: T[], step = 100): {shown: T[]; more: ReactNode} {
  const [limit, setLimit] = useState(step);
  return {shown: items.slice(0, limit), more: items.length > limit && <div className="more"><Button onClick={() => setLimit(limit + step)}>Mostrar {Math.min(step, items.length - limit)} más</Button><span className="muted">{limit} de {items.length}</span></div>};
}

export function Stat({label, value, note, help, tone}: {label: string; value: ReactNode; note?: ReactNode; help?: ReactNode; tone?: 'bad' | 'ok'}) {
  return <div className={`stat ${tone ? `stat-${tone}` : ''}`}><span>{label}{help}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>;
}

/** Paso que falta para que una sección tenga datos. */
export function NeedsProgram({project, children}: {project: Project; children: ReactNode}) {
  const {go} = useStore(), empty = !project.concepts.length;
  return <Empty icon={empty ? ArrowRight : Lock} title={empty ? 'Primero agrega los conceptos.' : 'Primero fija el programa.'} actions={<Button tone="primary" onClick={() => go(empty ? 'presupuesto' : 'programa')}>{empty ? 'Ir a Presupuesto' : 'Ir a Programa'}</Button>}>{children}</Empty>;
}

export function FreezeDialog({project, onClose}: {project: Project; onClose(): void}) {
  const {update, toast} = useStore(), {error, attempt} = useErrorText(), issues = freezeBlockers(project), pending = issues.some(issue => issue.startsWith('Falta repartir'));
  return <Dialog title="Fijar programa" onClose={onClose}>
    <p>El programa fijo es la referencia contra la que se mide el avance real. Después podrás editarlo, pero cada cambio se confirma y queda en el historial.</p>
    {issues.length > 0 && <div className="todo"><strong>Antes falta:</strong><ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>{pending && <Button small onClick={() => { update(distributePending(project)); toast('Los conceptos pendientes se repartieron de forma pareja en sus fechas.'); }}>Repartir los pendientes de forma pareja</Button>}</div>}
    <FormError>{error}</FormError>
    <footer className="dialog-actions"><Button onClick={onClose}>Cancelar</Button><Button tone="primary" icon={Lock} disabled={!!issues.length} onClick={() => { if (attempt(() => update(freezeProject(project)))) { toast(`Programa fijo con ${plural(project.concepts.length, 'concepto', 'conceptos')}. Ya puedes capturar avance real.`); onClose(); } }}>Fijar programa</Button></footer></Dialog>;
}
export const ProgramState = ({project}: {project: Project}) => <span className={`badge ${project.baseline ? 'badge-onTime' : ''}`}>{project.baseline ? <Lock size={14} aria-hidden/> : <LockOpen size={14} aria-hidden/>}{project.baseline ? 'Programa fijo' : 'En borrador'}</span>;
