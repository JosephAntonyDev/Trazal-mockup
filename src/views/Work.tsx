import {useState} from 'react';
import {ArrowRight, BellRing, CalendarRange, Check, FileSpreadsheet, HardHat, Lock, NotebookPen, Pencil, Plus, Trash2, Wallet} from 'lucide-react';
import {addDays, daysBetween, isDay, today} from '../core/dates.ts';
import {incomesOf, totalOf} from '../core/flow.ts';
import {dayText, money, percent, periodText, plural, share, signedMoney} from '../core/format.ts';
import {budgetTotals, conceptRow, conceptTotal, projectMetrics, progressOf, quantityOf, STATUS_LABEL} from '../core/project.ts';
import {rowDifference, workReading} from '../core/reading.ts';
import type {Day, Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {ProgramState, Stat, StatusBadge, toneStatus} from '../ui/bits.tsx';
import {CurveChart, CurveLegend} from '../ui/CurveChart.tsx';
import {Button, DateField, PageHead, PlanBar} from '../ui/kit.tsx';
import {Tape} from '../ui/Tape.tsx';
import {useWorkDownloads} from './Curve.tsx';
import {WorkDialog} from './forms.tsx';

function Reminder({work}: {work: Project}) {
  const {update, toast} = useStore(), [text, setText] = useState(''), [date, setDate] = useState<Day | ''>(''), left = work.reminder ? daysBetween(today(), work.reminder.date) : 0;
  return <section className="panel panel-pad"><h2><BellRing size={18} aria-hidden/>Recordatorio de plazo</h2>
    {work.reminder ? <div className="reminder"><div><strong>{work.reminder.text}</strong><p className={left < 0 ? 'bad' : 'muted'}>{dayText(work.reminder.date)} · {left === 0 ? 'es hoy' : left > 0 ? `faltan ${plural(left, 'día', 'días')}` : `venció hace ${plural(-left, 'día', 'días')}`}</p></div><Button small icon={Check} onClick={() => { const before = work; update({...work, reminder: undefined}); toast('Recordatorio completado.', 'ok', {label: 'Deshacer', run: () => update(before)}); }}>Listo</Button></div>
      : <form className="reminder-form" onSubmit={event => { event.preventDefault(); if (text.trim() && isDay(date)) { update({...work, reminder: {date, text: text.trim()}}); setText(''); setDate(''); } }}><input className="input" value={text} maxLength={200} aria-label="Qué recordar" placeholder="Ej. Entregar la estimación 3" onChange={event => setText(event.target.value)}/><DateField compact label="Fecha" value={date} min={today()} onChange={setDate}/><Button small type="submit" disabled={!text.trim() || !isDay(date)}>Guardar</Button></form>}</section>;
}
function Notes({work}: {work: Project}) {
  const {update, toast} = useStore(), [text, setText] = useState('');
  return <section className="panel panel-pad"><h2><NotebookPen size={18} aria-hidden/>Notas de la obra</h2>
    <form className="note-form" onSubmit={event => { event.preventDefault(); if (text.trim()) { update({...work, notes: [text.trim(), ...work.notes]}); setText(''); } }}><input className="input" value={text} maxLength={500} aria-label="Nota nueva" placeholder="Escribe algo que no quieras olvidar" onChange={event => setText(event.target.value)}/><Button icon={Plus} type="submit" aria-label="Agregar nota" title="Agregar nota" disabled={!text.trim()}/></form>
    {work.notes.length ? <ul className="notes">{work.notes.map((note, index) => <li key={`${index}-${note}`}><span>{note}</span><Button small icon={Trash2} tone="quiet" aria-label="Eliminar nota" title="Eliminar nota" onClick={() => { const before = work; update({...work, notes: work.notes.filter((_, other) => other !== index)}); toast('Nota eliminada.', 'ok', {label: 'Deshacer', run: () => update(before)}); }}/></li>)}</ul> : <p className="muted notes-empty">Aún no hay notas.</p>}</section>;
}

/** El siguiente paso útil según lo que ya tiene la obra. */
function nextStep(work: Project, hasProgress: boolean): {icon: typeof Lock; title: string; text: string; action: string; section: 'presupuesto' | 'programa' | 'avance' | 'flujo'} | null {
  if (!work.concepts.length) return {icon: FileSpreadsheet, title: 'Agrega los conceptos', text: 'Forman el presupuesto y después el programa.', action: 'Ir a Presupuesto', section: 'presupuesto'};
  if (!work.baseline) return {icon: Lock, title: 'Fija el programa', text: 'Reparte los conceptos en sus fechas y fíjalo para medir el avance.', action: 'Ir a Programa', section: 'programa'};
  if (!hasProgress && work.start <= today()) return {icon: HardHat, title: 'Captura el primer avance', text: 'Así sabrás si la obra va a tiempo.', action: 'Ir a Avance real', section: 'avance'};
  if (!work.expenses.length && work.start <= today()) return {icon: Wallet, title: 'Registra los gastos', text: 'Con ellos verás el saldo y el costo final estimado.', action: 'Ir a Flujo de efectivo', section: 'flujo'};
  return null;
}

export function WorkView({work}: {work: Project}) {
  const {cut, go} = useStore(), [editing, setEditing] = useState(false), metrics = projectMetrics(work, cut), reading = workReading(work, metrics), {busy, whole} = useWorkDownloads(work), totals = budgetTotals(work), step = nextStep(work, metrics.hasProgress), executed = share(metrics.ev, metrics.bac), planned = share(metrics.pv, metrics.bac);
  const collected = incomesOf(work).filter(item => item.date <= cut).reduce((sum, item) => sum + totalOf(item), 0), paid = work.expenses.filter(item => item.date <= cut).reduce((sum, item) => sum + totalOf(item), 0);
  const attention = work.baseline ? work.concepts.map(concept => conceptRow(work, concept, cut)).filter(row => row.status === 'late').sort((a, b) => rowDifference(a) - rowDifference(b)).slice(0, 4) : [], coming = work.concepts.filter(concept => concept.start > cut && concept.start <= addDays(cut, 14)).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 4);
  const recent = [
    ...work.concepts.flatMap(concept => progressOf(work, concept.id).map(entry => ({id: entry.id, date: entry.end, kind: 'Avance', text: concept.description, value: percent(share(quantityOf(concept, entry), concept.quantity)), section: 'avance' as const}))),
    ...work.expenses.map(item => ({id: item.id, date: item.date, kind: 'Gasto', text: item.label, value: money(-totalOf(item)), section: 'flujo' as const})), ...incomesOf(work).map(item => ({id: item.id, date: item.date, kind: 'Cobro', text: item.label, value: signedMoney(totalOf(item)), section: 'flujo' as const})),
  ].filter(item => item.date <= cut).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return <>
    <PageHead title={work.name} lead={<>{work.type}{work.dimensions && ` · ${work.dimensions}`}<br/>{periodText(work.start, work.end)}</>} actions={<><Button icon={Pencil} onClick={() => setEditing(true)}>Editar obra</Button><Button icon={FileSpreadsheet} disabled={busy || !work.concepts.length} onClick={whole} title="Todo lo de esta obra en un solo Excel">Descargar obra completa</Button><Button icon={HardHat} tone="primary" disabled={!work.baseline} title={work.baseline ? undefined : 'Primero fija el programa'} onClick={() => go('avance', {params: {capturar: '1'}})}>Capturar avance</Button></>}/>
    <Tape/>
    <section className={`verdict verdict-${reading.tone}`}><div className="verdict-text"><StatusBadge status={toneStatus(reading.tone)} label={reading.label}/><h2>{reading.text}</h2></div>{work.baseline && <PlanBar executed={executed} planned={planned} label={`Ejecutado ${percent(executed)}, programado ${percent(planned)}`}/>}
      <div className={`verdict-stats ${work.baseline ? '' : 'no-bar'}`}><Stat label="Presupuesto sin IVA" value={money(totals.subtotal)} note={totals.total === null ? 'IVA por definir' : `${money(totals.total)} con IVA`}/><Stat label="Ejecutado" value={money(metrics.ev)} note={`${percent(executed)} de la obra`}/><Stat label="Gastado sin IVA" value={money(metrics.ac)} note={`${percent(share(metrics.ac, metrics.bac))} del presupuesto`}/><Stat label="Saldo" value={money(collected - paid)} tone={collected - paid < 0 ? 'bad' : undefined} note="Cobrado menos gastado, con IVA"/></div></section>
    <div className="overview"><div className="stack">
        {step && <section className="step"><step.icon size={24} aria-hidden/><div><h2>{step.title}</h2><p>{step.text}</p></div><Button onClick={() => go(step.section)}>{step.action}</Button></section>}
        {(metrics.hasProgram || metrics.hasExpenses) && <section className="panel curve-panel"><header><h2>Curva S</h2><CurveLegend metrics={metrics}/><Button small className="push" icon={ArrowRight} onClick={() => go('curva')}>Ver completa</Button></header><CurveChart project={work} cut={cut} metrics={metrics} height={290} compact/></section>}
        <section className="panel"><header><h2>Últimos movimientos</h2></header>{recent.length ? <ul className="recent">{recent.map(item => <li key={item.id}><button type="button" onClick={() => go(item.section)}><time>{dayText(item.date)}</time><span><small>{item.kind}</small>{item.text}</span><strong>{item.value}</strong></button></li>)}</ul> : <p className="nothing">Aquí verás los avances, gastos y cobros más recientes.</p>}</section></div>
      <div className="stack">{work.baseline && <section className="panel"><header><h2>Requieren atención</h2></header>{attention.length ? <ul className="attention">{attention.map(row => <li key={row.concept.id}><button type="button" onClick={() => go('programa', {params: {concepto: row.concept.id}})}><span><b>{row.concept.code}</b>{row.concept.description}</span><PlanBar executed={share(row.executed, row.concept.quantity)} planned={share(row.plannedAmount, conceptTotal(row.concept))} label={STATUS_LABEL[row.status]}/><small className="bad">{signedMoney(rowDifference(row))} contra el programa</small></button></li>)}</ul> : <p className="nothing">Ningún concepto va atrasado a esta fecha.</p>}</section>}
        {coming.length > 0 && <section className="panel"><header><h2><CalendarRange size={18} aria-hidden/>Empiezan pronto</h2></header><ul className="attention">{coming.map(concept => <li key={concept.id}><button type="button" onClick={() => go('programa', {params: {concepto: concept.id}})}><span><b>{concept.code}</b>{concept.description}</span><small>El {dayText(concept.start)}</small></button></li>)}</ul></section>}
        <Reminder work={work}/><Notes work={work}/><section className="panel panel-pad"><h2>Estado del programa</h2><p className="program-line"><ProgramState project={work}/>{work.changes?.length ? <button type="button" className="link" onClick={() => go('programa')}>{plural(work.changes.length, 'cambio en el historial', 'cambios en el historial')}</button> : <span className="muted">Sin cambios registrados</span>}</p></section></div></div>
    {editing && <WorkDialog project={work} onClose={() => setEditing(false)}/>}
  </>;
}
