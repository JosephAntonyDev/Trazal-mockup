import {useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {addDays, clampDay, daysBetween, duration, eachDay} from '../core/dates.ts';
import {monthShort, monthText, percent, quantity, dayText, weekday} from '../core/format.ts';
import {conceptRow, progressOf} from '../core/project.ts';
import type {Concept, Day, Project} from '../core/types.ts';
import {cx} from './kit.tsx';

export type Zoom = 'day' | 'week' | 'month';
export const ZOOMS: {id: Zoom; label: string}[] = [{id: 'day', label: 'Días'}, {id: 'week', label: 'Semanas'}, {id: 'month', label: 'Meses'}];
const BASE: Record<Zoom, number> = {day: 46, week: 15, month: 4.4}, ROW = 66, HEAD = 54;

function segments(concept: Concept): [Day, Day][] {
  const days = [...concept.daily ?? []].filter(day => day.quantity > 0).map(day => day.date).sort(), list: [Day, Day][] = [];
  for (const day of days) { const last = list.at(-1); if (last && addDays(last[1], 1) === day) last[1] = day; else list.push([day, day]); }
  return list;
}

/**
 * Cronograma con el concepto siempre visible. Solo dibuja las filas y los días que caben en pantalla,
 * así responde igual con siete conceptos que con dos mil.
 */
export function Timeline({project, concepts, cut, zoom, mode, selected, onSelect, focus, note}: {project: Project; concepts: Concept[]; cut: Day; zoom: Zoom; mode: 'plan' | 'progress'; selected?: string; onSelect(id: string): void; focus?: {day: Day; at: number}; note(concept: Concept): ReactNode}) {
  const box = useRef<HTMLDivElement>(null), [view, setView] = useState({left: 0, top: 0, width: 0, height: 0});
  const count = duration(project.start, project.end), name = view.width < 720 ? 158 : 340, px = Math.max(BASE[zoom], (view.width - name - 2) / count), width = count * px;
  useLayoutEffect(() => {
    const node = box.current!;
    let frame = 0;
    const read = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setView({left: node.scrollLeft, top: node.scrollTop, width: node.clientWidth, height: node.clientHeight})); };
    const watcher = new ResizeObserver(read);
    watcher.observe(node); node.addEventListener('scroll', read, {passive: true}); read();
    return () => { cancelAnimationFrame(frame); watcher.disconnect(); node.removeEventListener('scroll', read); };
  }, []);
  const ready = view.width > 0, target = focus?.day ?? cut;
  // Al abrir y al cambiar de escala se parte de la fecha que se consulta.
  useEffect(() => { if (ready) box.current!.scrollLeft = Math.max(0, daysBetween(project.start, clampDay(target, project.start, project.end)) * px - (focus ? 24 : (view.width - name) * .6)); }, [ready, zoom, focus?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || !focus || !selected) return;
    const index = concepts.findIndex(concept => concept.id === selected), node = box.current!;
    if (index * ROW < node.scrollTop || (index + 1) * ROW > node.scrollTop + node.clientHeight - HEAD) node.scrollTop = index * ROW;
  }, [ready, focus?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = Math.max(0, Math.floor(view.left / px) - 2), to = Math.min(count - 1, Math.ceil((view.left + view.width - name) / px) + 2);
  const first = Math.max(0, Math.floor(view.top / ROW) - 2), rows = concepts.slice(first, Math.ceil((view.top + view.height) / ROW) + 2);
  const days = useMemo(() => ready ? eachDay(addDays(project.start, from), addDays(project.start, to)) : [], [ready, project.start, from, to]);
  const months = useMemo(() => { const list: {day: Day; x: number; width: number}[] = []; for (let day = project.start; day <= project.end;) { const next = addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7) + '-01', end = next > project.end ? addDays(project.end, 1) : next; list.push({day, x: daysBetween(project.start, day) * px, width: daysBetween(day, end) * px}); day = end; } return list; }, [project.start, project.end, px]);
  const x = (day: Day) => daysBetween(project.start, day) * px;
  const cutX = cut < project.start ? -1 : (daysBetween(project.start, clampDay(cut, project.start, project.end)) + 1) * px;
  return <div className="timeline" ref={box} style={{height: Math.min(concepts.length * ROW + HEAD + 14, 560)}} tabIndex={0} role="region" aria-label="Cronograma de la obra">
    <div className="timeline-inner" style={{width: name + width, height: concepts.length * ROW + HEAD}}>
      <div className="timeline-head" style={{height: HEAD}}><div className="timeline-corner" style={{width: name}}>Concepto</div>
        {ready && <div className="timeline-scale" style={{width}}>{months.filter(month => month.width > 30).map(month => <span key={month.day} className="timeline-month" style={{left: month.x, width: month.width}}><b style={{left: name + 8}}>{month.width > 130 ? monthText(month.day) : monthShort(month.day)}</b></span>)}
          {zoom === 'day' ? days.map(day => <span key={day} className={cx('timeline-day', day === cut && 'is-cut')} style={{left: x(day), width: px}}><small>{weekday(day)}</small>{Number(day.slice(8))}</span>)
            : px * 7 > 30 && days.filter(day => new Date(`${day}T12:00:00`).getDay() === 1).map(day => <span key={day} className="timeline-week" style={{left: x(day)}}>{Number(day.slice(8))}</span>)}</div>}</div>
      {rows.map((concept, index) => {
        const row = conceptRow(project, concept, cut), quantities = zoom === 'day' ? new Map(concept.daily?.map(day => [day.date, day.quantity])) : null, history = mode === 'progress' ? progressOf(project, concept.id).filter(entry => entry.end <= cut) : [];
        const byDay = new Map(history.map(entry => [entry.end, entry])), done = concept.quantity > 0 ? row.executed / concept.quantity * 100 : 0, parts = segments(concept);
        return <div key={concept.id} className={cx('timeline-row', concept.id === selected && 'is-selected')} style={{top: HEAD + (first + index) * ROW, height: ROW}} onClick={() => onSelect(concept.id)}>
          <div className="timeline-name" style={{width: name}}><button type="button" aria-pressed={concept.id === selected} title={`${concept.code} · ${concept.description}`}><b>{concept.code}</b><span>{concept.description}</span></button><small>{note(concept)}</small></div>
          <div className="timeline-track" style={{width}}>
            {zoom !== 'day' ? <>{parts.map(([start, end]) => <i key={start} className="bar" title={`${dayText(start)} – ${dayText(end)}`} style={{left: x(start), width: (daysBetween(start, end) + 1) * px}}/>)}
                {mode === 'plan' && done > 0 && concept.start && <i className="bar-done" title={`Ejecutado ${percent(Math.round(done * 10) / 10)}`} style={{left: x(concept.start) + 5, width: Math.max(2, (duration(concept.start, concept.end) * px - 10) * done / 100)}}/>}
                {history.map(entry => <i key={entry.id} className="dot" style={{left: x(entry.end) + px / 2}} title={`${dayText(entry.end)}: ${percent(Math.round(entry.percent * 10) / 10)}`}/>)}</>
              : days.map(day => { const amount = quantities!.get(day), entry = byDay.get(day); return entry ? <span key={day} className="cell cell-done" style={{left: x(day), width: px}} title={`${dayText(day)}: lleva ${percent(Math.round(entry.percent * 10) / 10)}`}>{Math.floor(entry.percent)}%</span> : amount ? <span key={day} className={cx('cell', mode === 'progress' && 'cell-soft')} style={{left: x(day), width: px}} title={`${dayText(day)}: ${quantity(amount)} ${concept.unit} programados`}>{mode === 'plan' ? amount >= 1000 ? `${Math.round(amount / 100) / 10}k` : quantity(Math.round(amount * (amount < 10 ? 100 : 10)) / (amount < 10 ? 100 : 10)) : ''}</span> : null; })}
          </div></div>;
      })}
      {ready && cutX >= 0 && <i className="timeline-cut" style={{left: name + cutX, top: HEAD}}/>}
    </div></div>;
}
