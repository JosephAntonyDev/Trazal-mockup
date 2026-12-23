import {useEffect, useMemo, useState} from 'react';
import {CalendarRange, CalendarSearch, History, Lock, Pencil, Plus, Sheet, SlidersHorizontal} from 'lucide-react';
import {eachDay} from '../core/dates.ts';
import {dayText, daysText, matches, momentText, money, percent, periodText, plural, priceText, quantity, share, weekday} from '../core/format.ts';
import {conceptRow, conceptTotal, distributeDaily, distributeMoney, effectiveAmounts, isPlanComplete, plannedMoney, plannedQuantity, projectMetrics, roundMoney, saveAmounts, savePlan, unitPriceOf, budgetTotals} from '../core/project.ts';
import type {Concept, Day, Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {FreezeDialog, ProgramState, Stat, useMore} from '../ui/bits.tsx';
import {Button, Dialog, Empty, FormError, Help, NumberInput, PageHead, Tabs, toNumber, useErrorText} from '../ui/kit.tsx';
import {Tape} from '../ui/Tape.tsx';
import {Timeline, ZOOMS, type Zoom} from '../ui/Timeline.tsx';
import {ConceptDialog} from './forms.tsx';

/** Reparto por día de la cantidad o del importe. */
function SpreadDialog({project, concept, onClose}: {project: Project; concept: Concept; onClose(): void}) {
  const {guard, toast} = useStore(), {error, attempt} = useErrorText(), days = useMemo(() => eachDay(concept.start, concept.end), [concept]);
  const [tab, setTab] = useState<'quantity' | 'money'>('quantity'), [own, setOwn] = useState(!!concept.amounts?.length);
  const texts = (items: {date: Day; value: number}[]) => Object.fromEntries(items.map(item => [item.date, String(item.value)]));
  const [daily, setDaily] = useState(() => texts((concept.daily ?? []).map(day => ({date: day.date, value: day.quantity})))), [amounts, setAmounts] = useState(() => texts(effectiveAmounts(concept).map(day => ({date: day.date, value: day.amount}))));
  const isMoney = tab === 'money', values = isMoney ? amounts : daily, set = isMoney ? setAmounts : setDaily, goal = isMoney ? conceptTotal(concept) : concept.quantity;
  const total = Math.round(days.reduce((sum, day) => sum + (toNumber(values[day] ?? '') || 0), 0) * 10_000) / 10_000, left = Math.round((goal - total) * 10_000) / 10_000, show = (value: number) => isMoney ? money(value) : `${quantity(value)} ${concept.unit}`;
  const even = (weekends: boolean) => {
    const chosen = weekends ? days : days.filter(day => new Date(`${day}T12:00:00`).getDay() !== 0);
    if (!chosen.length) return;
    const spread = isMoney ? distributeMoney(goal, chosen[0], addEnd(chosen)).map(day => day.amount) : distributeDaily(goal, chosen[0], addEnd(chosen)).map(day => day.quantity);
    set(Object.fromEntries(chosen.map((day, index) => [day, String(spread[index] ?? 0)])));
  };
  // Un período corrido con tantos días como los elegidos da el mismo reparto exacto.
  const addEnd = (chosen: Day[]) => new Date(Date.parse(chosen[0]) + (chosen.length - 1) * 86_400_000).toISOString().slice(0, 10);
  const save = () => attempt(() => {
    const list = days.map(day => ({date: day, value: toNumber(values[day] ?? '') || 0})).filter(day => day.value > 0);
    const apply = (edit?: {author: string; reason: string}) => isMoney ? saveAmounts(project, concept.id, own ? list.map(day => ({date: day.date, amount: roundMoney(day.value)})) : undefined, edit) : savePlan(project, concept.id, list.map(day => ({date: day.date, quantity: day.value})), edit);
    apply(project.baseline ? {author: 'Comprobación', reason: ''} : undefined);
    onClose();
    guard(project, `Cambiar el reparto de ${concept.code}.`, apply, () => toast('Reparto guardado.'));
  });
  return <Dialog title={`Reparto de ${concept.code}`} onClose={onClose} help={<Help title="Reparto por día">La cantidad dice cuánto se construye cada día. El importe dice cuánto dinero se programa; normalmente sigue a la cantidad, pero puedes repartirlo aparte.</Help>}>
    <Tabs label="Qué repartir" value={tab} onChange={setTab} items={[{id: 'quantity', label: 'Cantidad'}, {id: 'money', label: 'Importe'}]}/>
    {isMoney && <label className="check spread-own"><input type="checkbox" checked={own} onChange={event => setOwn(event.target.checked)}/><span>Repartir el dinero aparte de la cantidad</span></label>}
    <div className={`spread-total ${left === 0 ? 'ok' : left < 0 ? 'bad' : ''}`} aria-live="polite"><strong>{show(total)} de {show(goal)}</strong><span>{left === 0 ? 'Completo' : left > 0 ? `Falta ${show(left)}` : `Sobra ${show(-left)}`}</span></div>
    {(!isMoney || own) && <><div className="row"><Button small onClick={() => even(true)}>Parejo, todos los días</Button><Button small onClick={() => even(false)}>Parejo, sin domingos</Button><Button small tone="quiet" onClick={() => set({})}>Limpiar</Button></div>
      <div className="spread">{days.map(day => <label key={day}><span><small>{weekday(day)}</small>{dayText(day).slice(0, 5)}</span><NumberInput value={values[day] ?? ''} aria-label={dayText(day)} placeholder="0" onChange={value => set({...values, [day]: value})}/></label>)}</div></>}
    <FormError>{error}</FormError><footer className="dialog-actions"><Button onClick={onClose}>Cancelar</Button><Button tone="primary" onClick={save}>Guardar reparto</Button></footer></Dialog>;
}

/** Histograma de lo programado por día, con lo que ya pasó al corte más marcado. */
function DailyBars({concept, cut}: {concept: Concept; cut: Day}) {
  const days = concept.start ? eachDay(concept.start, concept.end) : [], amounts = new Map(effectiveAmounts(concept).map(day => [day.date, day.amount])), quantities = new Map(concept.daily?.map(day => [day.date, day.quantity])), max = Math.max(1, ...amounts.values());
  if (!amounts.size) return null;
  return <figure className="daily-bars"><figcaption>Importe programado por día</figcaption><svg viewBox={`0 0 ${days.length * 10} 60`} preserveAspectRatio="none" role="img" aria-label={`Reparto de ${concept.code} en ${days.length} días`}>{days.map((day, index) => { const value = amounts.get(day) ?? 0, height = value / max * 58; return <rect key={day} x={index * 10 + 1} width="8" y={60 - height} height={height} className={day <= cut ? 'past' : ''}><title>{`${dayText(day)}: ${money(value)}, ${quantity(quantities.get(day) ?? 0)} ${concept.unit}`}</title></rect>; })}</svg><div><small>{dayText(concept.start)}</small><small>Máximo: {money(max)}</small><small>{dayText(concept.end)}</small></div></figure>;
}

export function ProgramView({work}: {work: Project}) {
  const {cut, route, go} = useStore(), wanted = route.params.get('concepto') ?? '';
  const [zoom, setZoom] = useState<Zoom>('month'), [query, setQuery] = useState(''), [selected, setSelected] = useState(wanted || work.concepts[0]?.id || '');
  const [focus, setFocus] = useState<{day: Day; at: number}>(), [form, setForm] = useState<Concept | 'new' | null>(null), [spread, setSpread] = useState(false), [freezing, setFreezing] = useState(false);
  const concepts = work.concepts.filter(concept => matches(`${concept.code} ${concept.description}`, query)), concept = work.concepts.find(item => item.id === selected) ?? work.concepts[0], metrics = projectMetrics(work, cut), total = budgetTotals(work).subtotal, ready = work.concepts.filter(isPlanComplete).length;
  const changes = [...work.changes ?? []].reverse(), {shown, more} = useMore(changes, 8);
  const firstDay = (item: Concept) => [...item.daily ?? []].sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? item.start;
  useEffect(() => { const item = work.concepts.find(other => other.id === wanted); if (item) { setSelected(item.id); setQuery(''); if (item.start) setFocus({day: firstDay(item), at: Date.now()}); } }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  const row = concept && conceptRow(work, concept, cut), planned = work.baseline ? metrics.pv : roundMoney(work.concepts.reduce((sum, item) => sum + effectiveAmounts(item).filter(day => day.date <= cut).reduce((value, day) => value + day.amount, 0), 0));
  return <>
    <PageHead title="Programa de obra" lead="Cuándo se hace cada concepto y cuánto dinero corresponde a cada día." help={<Help title="Programa de obra">Primero reparte cada concepto en sus fechas. Cuando esté completo, fija el programa: será la referencia para medir el avance real y la Curva S.</Help>}
      actions={<><Button icon={Sheet} onClick={() => go('importar')}>Importar desde Excel</Button><Button icon={Plus} onClick={() => setForm('new')}>Agregar concepto</Button>{!work.baseline && work.concepts.length > 0 && <Button tone="primary" icon={Lock} onClick={() => setFreezing(true)}>Fijar programa</Button>}</>}/>
    <Tape/>
    {!work.concepts.length || !concept ? <section className="panel"><Empty icon={CalendarRange} title="El programa se arma con tus conceptos." actions={<Button tone="primary" icon={Plus} onClick={() => setForm('new')}>Agregar concepto</Button>}>Agrega el primero con sus fechas o tráelos desde Excel.</Empty></section> : <>
      <section className="stats"><Stat label="Programado al corte" value={money(planned)} note={`${percent(share(planned, total))} del presupuesto`}/><Stat label="Repartidos por completo" value={`${ready} de ${work.concepts.length}`} note={ready === work.concepts.length ? 'Todos los conceptos tienen fechas' : `Falta ${plural(work.concepts.length - ready, 'concepto', 'conceptos')}`}/><Stat label="Plazo de la obra" value={daysText(work.start, work.end)} note={periodText(work.start, work.end)}/><Stat label="Estado" value={<ProgramState project={work}/>} note={work.baseline ? `Desde el ${dayText(work.baseline.approvedAt.slice(0, 10))}` : 'Aún se edita sin confirmar'}/></section>
      <section className="panel"><header><h2>Cronograma</h2><label className="search"><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar concepto" aria-label="Buscar en el cronograma"/></label>
          <ul className="legend push"><li><i className="key-plan"/>Programado</li>{work.progress.length > 0 && <li><i className="key-done"/>Ejecutado</li>}<li><i className="key-cut"/>Corte</li></ul>
          <div className="segmented flat" role="group" aria-label="Escala">{ZOOMS.map(item => <button type="button" key={item.id} aria-pressed={zoom === item.id} onClick={() => setZoom(item.id)}>{item.label}</button>)}</div></header>
        {concepts.length ? <Timeline project={work} concepts={concepts} cut={cut} zoom={zoom} mode="plan" selected={concept.id} onSelect={setSelected} focus={focus} note={item => <>{item.start ? `${daysText(item.start, item.end)} · ` : ''}{isPlanComplete(item) ? <em className="ok">Completo</em> : <em className="bad">Falta {quantity(Math.round((item.quantity - plannedQuantity(item)) * 10_000) / 10_000)} {item.unit}</em>}</>}/> : <p className="nothing">Ningún concepto coincide con «{query}».</p>}</section>
      <section className="panel detail"><header><h2><span className="code">{concept.code}</span>{concept.description}</h2><div className="row push"><Button small icon={CalendarSearch} disabled={!concept.start} onClick={() => { setQuery(''); setFocus({day: firstDay(concept), at: Date.now()}); }}>Ver sus fechas</Button><Button small icon={SlidersHorizontal} disabled={!concept.start} onClick={() => setSpread(true)}>Cambiar reparto</Button><Button small icon={Pencil} onClick={() => setForm(concept)}>Editar concepto</Button></div></header>
        <div className="detail-body"><dl className="facts"><div><dt>Período</dt><dd>{concept.start ? periodText(concept.start, concept.end) : 'Sin fechas'}</dd></div><div><dt>Cantidad</dt><dd>{quantity(concept.quantity)} {concept.unit}</dd></div><div><dt>Precio unitario</dt><dd>{priceText(unitPriceOf(concept))}</dd></div><div><dt>Importe</dt><dd>{money(conceptTotal(concept))}</dd></div><div><dt>Programado al corte</dt><dd>{quantity(row!.planned)} {concept.unit} · {money(row!.plannedAmount)}</dd></div><div><dt>Dinero</dt><dd>{concept.amounts?.length ? plannedMoney(concept) === conceptTotal(concept) ? 'Repartido aparte' : `Reparto aparte: falta ${money(roundMoney(conceptTotal(concept) - plannedMoney(concept)))}` : 'Sigue a la cantidad'}</dd></div></dl><DailyBars concept={concept} cut={cut}/></div></section>
      {work.baseline && <section className="panel"><header><h2><History size={19} aria-hidden/>Historial de cambios</h2><span className="muted">{changes.length ? plural(changes.length, 'cambio', 'cambios') : ''}</span></header>
        {changes.length ? <ol className="log">{shown.map(change => <li key={change.id}><time dateTime={change.at}>{momentText(change.at)}</time><div><strong>{change.action}</strong><p>{change.detail}</p>{change.reason && <p className="muted">Motivo: {change.reason}</p>}</div><span>{change.author}</span></li>)}</ol> : <p className="nothing">Nadie ha cambiado el programa desde que se fijó. Si alguien lo edita, aquí verás quién, cuándo y por qué.</p>}{more}</section>}</>}
    {form && <ConceptDialog project={work} concept={form === 'new' ? undefined : form} onClose={() => setForm(null)}/>}{spread && concept && <SpreadDialog project={work} concept={concept} onClose={() => setSpread(false)}/>}{freezing && <FreezeDialog project={work} onClose={() => setFreezing(false)}/>}
  </>;
}
