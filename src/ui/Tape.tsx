import {memo, useEffect, useMemo, useRef, useState} from 'react';
import {addDays, clampDay, daysBetween, duration, eachDay, today} from '../core/dates.ts';
import {dayLong, dayShort, monthShort} from '../core/format.ts';
import {useStore} from '../store.tsx';
import {Button, DateField, Help} from './kit.tsx';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null), [width, setWidth] = useState(0);
  useEffect(() => { const watcher = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width))); if (ref.current) watcher.observe(ref.current); return () => watcher.disconnect(); }, []);
  return [ref, width] as const;
}

/** Marcas de la cinta: día, semana y mes, según lo que quepa. */
const Ticks = memo(function Ticks({min, max, width}: {min: string; max: string; width: number}) {
  const count = duration(min, max), step = width / count;
  const {marks, months} = useMemo(() => {
    let marks = '';
    const months: {x: number; label: string}[] = [];
    eachDay(min, max).forEach((day, index) => {
      const x = Math.round(index * step) + 0.5, start = day.endsWith('-01'), monday = new Date(`${day}T12:00:00`).getDay() === 1;
      if (start) marks += `M${x} 0V44`; else if (monday && step * 7 > 5) marks += `M${x} 0V13`; else if (step > 4.5) marks += `M${x} 0V7`;
      if (start || index === 0) months.push({x, label: monthShort(day)});
    });
    return {marks, months: months.filter((month, index) => (months[index + 1]?.x ?? width) - month.x > 46)};
  }, [min, max, step, width]);
  return <svg width={width} height="44" aria-hidden><path d={marks}/>{months.map(month => <text key={month.x} x={month.x + 6} y="36">{month.label}</text>)}</svg>;
});

/**
 * La fecha de corte de la obra. La cinta se desenrolla desde el inicio hasta el día consultado
 * y todas las secciones se recalculan con ella.
 */
export function Tape() {
  const {work, cut, setCut, range} = useStore(), [ref, width] = useWidth<HTMLDivElement>();
  if (!work?.start) return null;
  const total = duration(range.min, range.max), position = duration(range.min, cut) / total * width;
  const elapsed = daysBetween(work.start, cut) + 1, length = duration(work.start, work.end), now = clampDay(today(), range.min, range.max);
  return <section className="tape" aria-label="Fecha de corte">
    <div className="tape-case"><strong>{elapsed < 1 ? 0 : elapsed}</strong><span>de {length} días{elapsed > length && <em> · {elapsed - length} después del término</em>}</span></div>
    <div className="tape-track" ref={ref}>
      {width > 0 && <><div className="tape-rest"><Ticks min={range.min} max={range.max} width={width}/></div>
        <div className="tape-pulled" style={{clipPath: `inset(0 ${width - position}px 0 0)`}}><Ticks min={range.min} max={range.max} width={width}/></div>
        {range.max > work.end && <span className="tape-end" style={{left: duration(range.min, work.end) / total * width}} title="Término de la obra"/>}
        <span className="tape-hook" style={{left: position}}><b className={position > width - 60 ? 'left' : position < 60 ? 'right' : ''}>{dayShort(cut)}</b></span></>}
      <input type="range" min="0" max={total - 1} value={daysBetween(range.min, cut)} aria-label="Mover la fecha de corte" aria-valuetext={dayLong(cut)} onChange={event => setCut(addDays(range.min, Number(event.target.value)))}/>
    </div>
    <div className="tape-tools"><DateField compact label="Corte" value={cut} min={range.min} max={range.max} reason="La cinta cubre el período de la obra y sus movimientos." onChange={setCut}/>
      <Button small onClick={() => setCut(now)} disabled={cut === now}>Hoy</Button>
      <Help title="Fecha de corte">Arrastra el gancho de la cinta o escribe una fecha para ver cómo iba la obra ese día. Programa, avance, flujo y Curva S usan la misma fecha.</Help></div>
  </section>;
}

/** La misma cinta, en chico, para las tarjetas. */
export function MiniTape({start, end}: {start: string; end: string}) {
  if (!start || !end) return <div className="mini-tape"/>;
  const done = Math.max(0, Math.min(1, (daysBetween(start, today()) + 1) / duration(start, end)));
  return <div className="mini-tape" role="img" aria-label={`Ha transcurrido ${Math.round(done * 100)} % del plazo`}><i style={{width: `${done * 100}%`}}/></div>;
}
