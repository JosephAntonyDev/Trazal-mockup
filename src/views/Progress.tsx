import {useMemo, useState} from 'react';
import {ClipboardList, Search, Ruler} from 'lucide-react';
import {dayText, matches, money, percent, plural, quantity, share, signedMoney} from '../core/format.ts';
import {conceptRow, progressOf, projectMetrics, quantityOf, roundMoney, valueAt, STATUS_LABEL, type ConceptStatus} from '../core/project.ts';
import {rowDifference, workReading} from '../core/reading.ts';
import type {Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {NeedsProgram, Stat, StatusBadge, toneStatus, useMore} from '../ui/bits.tsx';
import {Button, Chips, Empty, PageHead, PlanBar, Tabs} from '../ui/kit.tsx';
import {Tape} from '../ui/Tape.tsx';
import {Timeline, ZOOMS, type Zoom} from '../ui/Timeline.tsx';
import {ProgressDialog} from './forms.tsx';

type Filter = 'all' | ConceptStatus;
const PLURAL: Record<ConceptStatus, string> = {late: 'Atrasados', onTime: 'En tiempo', ahead: 'Adelantados', pending: 'Por iniciar', done: 'Terminados'};
export function ProgressView({work}: {work: Project}) {
  const {cut, route, go} = useStore(), [tab, setTab] = useState<'concepts' | 'calendar' | 'history'>('concepts'), [filter, setFilter] = useState<Filter>('all'), [query, setQuery] = useState(''), [zoom, setZoom] = useState<Zoom>('day'), [selected, setSelected] = useState(''), [capture, setCapture] = useState<string | true | null>(route.params.has('capturar') && work.baseline ? true : null);
  const closeCapture = () => { setCapture(null); if (route.params.has('capturar')) go('avance', {replace: true}); };
  const metrics = projectMetrics(work, cut), reading = workReading(work, metrics), rows = useMemo(() => work.concepts.map(concept => conceptRow(work, concept, cut)), [work, cut]);
  const count = (status: ConceptStatus) => rows.filter(row => row.status === status).length, active = filter !== 'all' && !count(filter) ? 'all' : filter;
  const found = rows.filter(row => (active === 'all' || row.status === active) && matches(`${row.concept.code} ${row.concept.description}`, query)), {shown, more} = useMore(found);
  const history = useMemo(() => work.concepts.flatMap(concept => { let before = 0; return progressOf(work, concept.id).map(entry => { const done = quantityOf(concept, entry), step = {concept, entry, done, added: Math.round((done - before) * 10_000) / 10_000, amount: roundMoney(valueAt(concept, done) - valueAt(concept, before))}; before = done; return step; }); }).filter(item => item.entry.end <= cut).sort((a, b) => b.entry.end.localeCompare(a.entry.end)), [work, cut]);
  const log = useMore(history.filter(item => matches(`${item.concept.code} ${item.concept.description} ${item.entry.note ?? ''}`, query)), 50);
  const executed = share(metrics.ev, metrics.bac), planned = share(metrics.pv, metrics.bac), difference = roundMoney(metrics.ev - metrics.pv);
  const locked = !work.baseline || !work.concepts.length;
  return <>
    <PageHead title="Avance real" lead="Lo que ya se construyó, comparado con lo que marca el programa." actions={!locked && <Button tone="primary" icon={Ruler} disabled={rows.every(row => row.closed)} onClick={() => setCapture(true)}>Capturar avance</Button>}/>
    <Tape/>
    {locked ? <section className="panel"><NeedsProgram project={work}>El avance se mide contra el programa fijo. Así sabrás si la obra va a tiempo.</NeedsProgram></section> : <>
      <section className={`verdict verdict-${reading.tone}`}><div className="verdict-text"><StatusBadge status={toneStatus(reading.tone)} label={reading.label}/><h2>{reading.text}</h2></div>
        <PlanBar executed={executed} planned={planned} label={`Ejecutado ${percent(executed)}, programado ${percent(planned)}`}/>
        <div className="verdict-stats"><Stat label="Ejecutado" value={money(metrics.ev)} note={percent(executed)}/><Stat label="Programado" value={money(metrics.pv)} note={percent(planned)}/><Stat label="Diferencia" value={signedMoney(difference)} tone={difference < 0 ? 'bad' : undefined} note={difference < 0 ? 'Falta por ejecutar' : 'Contra el programa'}/><Stat label="Conceptos terminados" value={`${count('done')} de ${rows.length}`} note={`Falta ejecutar ${money(roundMoney(metrics.bac - metrics.ev))}`}/></div></section>
      <section className="panel"><header className="tabs-head"><Tabs label="Vista del avance" value={tab} onChange={setTab} items={[{id: 'concepts', label: 'Conceptos', count: rows.length}, {id: 'calendar', label: 'Calendario'}, {id: 'history', label: 'Historial', count: history.length}]}/><label className="search push"><Search size={17} aria-hidden/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar concepto" aria-label="Buscar en el avance"/></label></header>
        {tab === 'concepts' && <><div className="panel-tools"><Chips label="Filtrar por estado" value={active} onChange={setFilter} items={[{id: 'all' as Filter, label: 'Todos', count: rows.length}, ...(['late', 'onTime', 'ahead', 'pending', 'done'] as const).filter(count).map(id => ({id: id as Filter, label: PLURAL[id], count: count(id)}))]}/></div>
          {found.length ? <ul className="progress-list">{shown.map(row => { const {concept} = row, done = share(row.executed, concept.quantity), plan = share(row.plannedAmount, valueAt(concept, concept.quantity)), gap = rowDifference(row), left = Math.round((concept.quantity - row.executed) * 10_000) / 10_000; return <li key={concept.id}>
            <div className="progress-name"><span><b>{concept.code}</b><StatusBadge status={row.status}/></span><p title={concept.description}>{concept.description}</p></div>
            <div className="progress-bar"><p><strong>{percent(done)}</strong><span>Programa: {percent(plan)}</span></p><PlanBar executed={done} planned={plan} label={`Ejecutado ${percent(done)}, programado ${percent(plan)}`}/><small>{row.finished ? `Del ${dayText(row.started!)} al ${dayText(row.finished)}` : row.started ? `Inició el ${dayText(row.started)}` : `Planeado del ${dayText(concept.start)} al ${dayText(concept.end)}`}</small></div>
            <div className="progress-left"><strong>{left > 0 ? `${quantity(left)} ${concept.unit}` : 'Completo'}</strong><small>{left > 0 ? 'por ejecutar' : `${quantity(concept.quantity)} ${concept.unit}`}</small></div><div className="progress-gap"><strong className={gap < 0 ? 'bad' : ''}>{gap === 0 ? 'Sin diferencia' : signedMoney(gap)}</strong><small>contra el programa</small></div>
            <Button small disabled={row.closed} onClick={() => setCapture(concept.id)}>{row.closed ? 'Medido' : 'Capturar'}</Button></li>; })}</ul> : <Empty icon={Search} title="Ningún concepto coincide." actions={<Button onClick={() => { setQuery(''); setFilter('all'); }}>Quitar filtros</Button>}/>}{more}</>}
        {tab === 'calendar' && <><div className="panel-tools"><ul className="legend"><li><i className="key-done"/>Avance registrado</li><li><i className="key-plan"/>Programado, sin registro ese día</li></ul><div className="segmented flat push" role="group" aria-label="Escala">{ZOOMS.map(item => <button type="button" key={item.id} aria-pressed={zoom === item.id} onClick={() => setZoom(item.id)}>{item.label}</button>)}</div></div><Timeline project={work} concepts={found.map(row => row.concept)} cut={cut} zoom={zoom} mode="progress" selected={selected} onSelect={setSelected} note={concept => { const row = rows.find(item => item.concept.id === concept.id)!; return <>{percent(share(row.executed, concept.quantity))} · {STATUS_LABEL[row.status]}</>; }}/></>}
        {tab === 'history' && (history.length ? <><table className="table"><thead><tr><th>Fecha</th><th>Concepto</th><th className="num">Acumulado</th><th className="num">Sumó</th><th className="num">Importe</th></tr></thead><tbody>{log.shown.map(({concept, entry, done, added, amount}) => <tr key={entry.id}><td data-label="Fecha" className="nowrap">{dayText(entry.end)}</td><td className="cell-main"><b>{concept.code}</b><span>{concept.description}</span>{entry.note && <small>«{entry.note}»</small>}</td><td data-label="Acumulado" className="num">{quantity(done)} <small>{concept.unit}</small><small className="block">{percent(share(done, concept.quantity))}</small></td><td data-label="Sumó" className="num">+{quantity(added)} <small>{concept.unit}</small></td><td data-label="Importe" className="num"><strong>{money(amount)}</strong></td></tr>)}</tbody></table>{log.more}</> : <Empty icon={ClipboardList} title="Aún no hay avances a esta fecha." actions={<Button tone="primary" onClick={() => setCapture(true)}>Capturar avance</Button>}>{work.progress.length ? `Hay ${plural(work.progress.length, 'registro', 'registros')} después del corte. Mueve la cinta para verlos.` : 'Registra la primera medición de la obra.'}</Empty>)}
      </section></>}
    {capture && <ProgressDialog project={work} conceptId={capture === true ? undefined : capture} onClose={closeCapture}/>}
  </>;
}
