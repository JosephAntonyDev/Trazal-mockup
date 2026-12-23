import {useMemo, useState} from 'react';
import {clampDay, daysBetween} from '../core/dates.ts';
import {dayLong, dayText, money, monthShort, shortMoney} from '../core/format.ts';
import {projectSeries, type CurvePoint, type Metrics} from '../core/project.ts';
import type {Day, Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {useWidth} from './Tape.tsx';

const NICE = [1, 2, 2.5, 5, 10];
function scale(max: number): number[] {
  const raw = max / 4, power = 10 ** Math.floor(Math.log10(raw)), step = NICE.find(value => value * power >= raw)! * power;
  return Array.from({length: Math.ceil(max / step) + 1}, (_, index) => index * step);
}
export const SERIES = [
  {id: 'pv', label: 'Programado', color: 'var(--pv)', about: 'Lo que debía estar hecho'},
  {id: 'ev', label: 'Ejecutado', color: 'var(--ev)', about: 'Lo que ya se construyó'},
  {id: 'ac', label: 'Gastado', color: 'var(--ac)', about: 'Lo que ya se gastó, sin IVA'},
] as const;

/** Programado, ejecutado y gastado acumulados. Un clic en la gráfica mueve la fecha de corte. */
export function CurveChart({project, cut, metrics, height: wanted = 420, compact}: {project: Project; cut: Day; metrics: Metrics; height?: number; compact?: boolean}) {
  const {setCut, range} = useStore(), [ref, width] = useWidth<HTMLDivElement>(), [hover, setHover] = useState<number | null>(null);
  const points = useMemo(() => projectSeries(project, cut), [project, cut]);
  const narrow = width < 560, height = narrow ? Math.min(wanted, 320) : wanted, left = narrow ? 58 : 68, right = compact ? 14 : narrow ? 12 : 104, top = compact ? 14 : 26, bottom = 30;
  const max = Math.max(1, metrics.hasProgram ? metrics.bac : 0, ...points.map(point => Math.max(metrics.hasProgram ? point.pv : 0, point.ev ?? 0, point.ac ?? 0))), ticks = scale(max * 1.02), peak = ticks.at(-1)!;
  const x = (index: number) => left + index / Math.max(1, points.length - 1) * (width - left - right), y = (value: number) => height - bottom - value / peak * (height - top - bottom);
  const value = (point: CurvePoint, id: typeof SERIES[number]['id']) => id === 'pv' ? metrics.hasProgram ? point.pv : null : point[id];
  const path = (id: typeof SERIES[number]['id']) => { let text = ''; points.forEach((point, index) => { const amount = value(point, id); if (amount !== null) text += `${text ? 'L' : 'M'}${x(index).toFixed(1)} ${y(amount).toFixed(1)}`; }); return text; };
  const cutIndex = points.length ? daysBetween(points[0].date, clampDay(cut, points[0].date, points.at(-1)!.date)) : 0, at = hover ?? cutIndex, point = points[at];
  const shown = SERIES.filter(series => points.some(item => value(item, series.id) !== null));
  const ends = shown.map(series => { const index = series.id === 'pv' ? points.length - 1 : cutIndex; return {...series, x: x(index), y: y(value(points[index], series.id) ?? 0)}; });
  // Las etiquetas de ejecutado y gastado se separan si caen juntas.
  const near = ends.filter(item => item.id !== 'pv').sort((a, b) => a.y - b.y), labels = new Map<string, number>(near.map(item => [item.id, item.y]));
  if (near.length === 2 && near[1].y - near[0].y < 20) { const middle = (near[0].y + near[1].y) / 2; labels.set(near[0].id, middle - 10); labels.set(near[1].id, middle + 10); }
  const locate = (clientX: number, node: Element) => { const box = node.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(1, (clientX - box.left - left) / (width - left - right))) * (points.length - 1)); };
  const gap = metrics.hasProgress && metrics.hasProgram && !compact && Math.abs(y(metrics.ev) - y(metrics.pv)) > 34;
  const step = Math.ceil(points.length / Math.max(2, (width - left - right) / 74) / 30);
  if (!points.length) return null;
  return <div className="curve" ref={ref} style={{height}}>{width > 0 && <><svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Curva S al ${dayLong(cut)}. Programado ${money(metrics.pv)}, ejecutado ${money(metrics.ev)}, gastado ${money(metrics.ac)}.`} tabIndex={0}
      onPointerMove={event => setHover(locate(event.clientX, event.currentTarget))} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onClick={event => setCut(clampDay(points[locate(event.clientX, event.currentTarget)].date, range.min, range.max))}
      onKeyDown={event => { const move = {ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30}[event.key]; if (move) { event.preventDefault(); setHover(Math.max(0, Math.min(points.length - 1, at + move))); } else if (event.key === 'Enter' && hover !== null) setCut(clampDay(points[hover].date, range.min, range.max)); }}>
      {ticks.map(tick => <g key={tick}><line className="grid" x1={left} x2={width - right} y1={y(tick)} y2={y(tick)}/><text x={left - 9} y={y(tick) + 4} textAnchor="end">{narrow ? shortMoney(tick).replace(' ', '') : shortMoney(tick)}</text></g>)}
      {points.map((item, index) => item.date.endsWith('-01') && (Number(item.date.slice(5, 7)) - 1) % Math.max(1, step) === 0 && x(index) < width - right - 20 && <g key={item.date}><line className="tick" x1={x(index)} x2={x(index)} y1={height - bottom} y2={height - bottom + 5}/><text x={x(index) + 4} y={height - 9}>{monthShort(item.date)}</text></g>)}
      {metrics.hasProgram && !compact && <g className="budget"><line x1={left} x2={width - right} y1={y(metrics.bac)} y2={y(metrics.bac)}/><text x={left + 8} y={y(metrics.bac) - 7}>Presupuesto {shortMoney(metrics.bac)}</text></g>}
      <line className="cut" x1={x(cutIndex)} x2={x(cutIndex)} y1={top - 10} y2={height - bottom}/>
      {shown.map(series => <path key={series.id} d={path(series.id)} stroke={series.color} className={series.id === 'pv' ? 'line planned' : 'line'}/>)}
      {gap && <g className="gap"><line x1={x(cutIndex)} x2={x(cutIndex)} y1={y(metrics.ev)} y2={y(metrics.pv)}/></g>}
      {hover !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={top - 10} y2={height - bottom}/>}
      {shown.map(series => { const amount = value(point, series.id); return amount !== null && <circle key={series.id} cx={x(at)} cy={y(amount)} r="5" fill={series.color}/>; })}
      {!compact && !narrow && ends.map(item => <text key={item.id} className="direct" x={item.x + 11} y={(labels.get(item.id) ?? item.y) + 5}>{item.label}</text>)}
    </svg>
    {hover !== null && <div className="curve-tip" style={{top: 8, ...(x(at) > width / 2 ? {right: width - x(at) + 16} : {left: x(at) + 16})}}><strong>{dayText(point.date)}</strong>{shown.map(series => { const amount = value(point, series.id); return <span key={series.id}><i style={{background: series.color}}/>{series.label}<b>{amount === null ? '—' : money(amount)}</b></span>; })}{point.date !== cut && <small>Haz clic para ver la obra a esta fecha.</small>}</div>}</>}</div>;
}
export const CurveLegend = ({metrics}: {metrics: Metrics}) => <ul className="legend">{SERIES.filter(series => series.id === 'pv' ? metrics.hasProgram : series.id === 'ev' ? metrics.hasProgress : metrics.hasExpenses).map(series => <li key={series.id} title={series.about}><i style={{background: series.color, height: 4, borderRadius: 2}}/>{series.label}</li>)}</ul>;
