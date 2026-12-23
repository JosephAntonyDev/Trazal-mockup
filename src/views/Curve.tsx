import {useState} from 'react';
import {ChartSpline, Download, FileSpreadsheet, FileText} from 'lucide-react';
import {curveWorkbook, workWorkbook} from '../core/excel-export.ts';
import {dayLong, dayText, money, percent, share, signedMoney} from '../core/format.ts';
import {projectMetrics, projectSeries, roundMoney} from '../core/project.ts';
import {curveReading} from '../core/reading.ts';
import type {Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {Stat, useMore} from '../ui/bits.tsx';
import {CurveChart, CurveLegend} from '../ui/CurveChart.tsx';
import {curveImage, fileName} from '../ui/files.ts';
import {Button, download, Empty, Help, PageHead} from '../ui/kit.tsx';
import {Tape} from '../ui/Tape.tsx';

export function useWorkDownloads(work: Project) {
  const {cut, toast} = useStore(), [busy, setBusy] = useState(false);
  const run = async (kind: string, make: () => Promise<Blob>, done: string) => { setBusy(true); try { download(await make(), fileName(work, kind)); toast(done); } catch (error) { toast((error as Error).message, 'error'); } finally { setBusy(false); } };
  return {busy, whole: () => run('Obra completa', async () => workWorkbook(work, cut, await curveImage(work, cut)), 'Obra completa descargada en un solo Excel.'), curve: () => run('Curva S', async () => curveWorkbook(work, cut, await curveImage(work, cut)), 'Curva S descargada en Excel.')};
}

export function CurveView({work}: {work: Project}) {
  const {cut, go} = useStore(), metrics = projectMetrics(work, cut), {busy, whole, curve} = useWorkDownloads(work), [scale, setScale] = useState<'week' | 'day'>('week'), [table, setTable] = useState(false);
  const has = metrics.hasProgram || metrics.hasExpenses, points = projectSeries(work, cut).slice(1), rows = scale === 'day' ? points : points.filter((point, index) => index === points.length - 1 || point.date === cut || new Date(`${point.date}T12:00:00`).getDay() === 0), {shown, more} = useMore(rows, 60);
  const variance = metrics.eac === null ? null : roundMoney(metrics.eac - metrics.bac), cell = (value: number | null) => value === null ? '—' : money(value);
  return <>
    <PageHead title="Curva S" lead="Programado, ejecutado y gastado, acumulados día por día." actions={<><Button icon={FileText} onClick={() => go('reporte')} title="Abre el reporte para imprimirlo o guardarlo como PDF">Reporte en PDF</Button><Button icon={Download} disabled={busy || !has} onClick={curve} title="Solo la gráfica y sus valores">Descargar Curva S</Button><Button icon={FileSpreadsheet} tone="primary" disabled={busy || !work.concepts.length} onClick={whole} title="Presupuesto, programa, avance, flujo y Curva S en un solo Excel">Descargar obra completa</Button></>}/>
    <Tape/>
    {!has ? <section className="panel"><Empty icon={ChartSpline} title="La curva aparece con el programa o los gastos." actions={<><Button tone="primary" onClick={() => go(work.concepts.length ? 'programa' : 'presupuesto')}>{work.concepts.length ? 'Fijar programa' : 'Agregar conceptos'}</Button><Button onClick={() => go('flujo')}>Registrar gastos</Button></>}>Fija el programa para ver lo planeado. Después, el avance y los gastos dibujan las otras dos líneas.</Empty></section> : <>
      <section className="panel curve-panel"><header><h2>{curveReading(metrics)}</h2><span className="push"><CurveLegend metrics={metrics}/></span></header><CurveChart project={work} cut={cut} metrics={metrics}/></section>
      <section className="stats"><Stat label="Programado" value={money(metrics.pv)} note={percent(share(metrics.pv, metrics.bac))}/><Stat label="Ejecutado" value={metrics.hasProgress ? money(metrics.ev) : 'Sin avance'} note={metrics.hasProgress && metrics.hasProgram ? `${signedMoney(roundMoney(metrics.ev - metrics.pv))} contra el programa` : undefined}/><Stat label="Gastado sin IVA" value={metrics.hasExpenses ? money(metrics.ac) : 'Sin gastos'} note={metrics.hasProgress && metrics.hasExpenses ? `${signedMoney(roundMoney(metrics.ev - metrics.ac))} contra lo ejecutado` : undefined}/><Stat label="Presupuesto" value={money(metrics.bac)} note="Total sin IVA"/></section>
      <section className="stats"><Stat label="Ritmo de obra (SPI)" help={<Help title="Ritmo de obra (SPI)">Lo ejecutado entre lo programado. 1.00 es ir a tiempo; 0.80 significa que se ha hecho el 80 % de lo que tocaba.</Help>} value={metrics.spi === null ? '—' : metrics.spi.toFixed(2)} tone={metrics.spi !== null && metrics.spi < .995 ? 'bad' : undefined} note={metrics.spi === null ? 'Falta programa y avance' : metrics.spi < .995 ? 'Más lento que el programa' : 'A tiempo o adelantada'}/>
        <Stat label="Rendimiento del gasto (CPI)" help={<Help title="Rendimiento del gasto (CPI)">Lo ejecutado entre lo gastado. Arriba de 1.00, cada peso rinde más de lo previsto; abajo, la obra está costando más.</Help>} value={metrics.cpi === null ? '—' : metrics.cpi.toFixed(2)} tone={metrics.cpi !== null && metrics.cpi < .995 ? 'bad' : undefined} note={metrics.cpi === null ? 'Falta avance o gastos' : `Cada $1.00 gastado rindió $${metrics.cpi.toFixed(2)}`}/>
        <Stat label="Costo final estimado" help={<Help title="Costo final estimado">Cuánto costaría terminar si el resto se ejecuta con el rendimiento de hoy. Es una proyección, no un compromiso.</Help>} value={cell(metrics.eac)} note={variance === null ? 'Aún no se puede estimar' : variance > 0 ? `${money(variance)} arriba del presupuesto` : `${money(-variance)} abajo del presupuesto`}/>
        <Stat label={metrics.finished ? 'Terminó el' : 'Término estimado'} help={<Help title="Término estimado">La fecha en que acabaría la obra si sigue al ritmo de hoy.</Help>} value={metrics.finish ? dayText(metrics.finish) : '—'} note={`Programado: ${dayText(work.end)}`}/></section>
      <section className="panel"><header><h2>Valores de la gráfica</h2>{table && <div className="segmented flat" role="group" aria-label="Detalle"><button type="button" aria-pressed={scale === 'week'} onClick={() => setScale('week')}>Por semana</button><button type="button" aria-pressed={scale === 'day'} onClick={() => setScale('day')}>Por día</button></div>}<Button small className="push" aria-expanded={table} onClick={() => setTable(!table)}>{table ? 'Ocultar tabla' : 'Ver tabla'}</Button></header>
        {table ? <><table className="table"><thead><tr><th>Fecha</th><th className="num">Programado</th><th className="num">Ejecutado</th><th className="num">Gastado</th></tr></thead><tbody>{shown.map(point => <tr key={point.date} className={point.date === cut ? 'is-cut' : ''}><td data-label="Fecha">{dayText(point.date)}{point.date === cut && <span className="badge">Corte</span>}</td><td data-label="Programado" className="num">{metrics.hasProgram ? money(point.pv) : '—'}</td><td data-label="Ejecutado" className="num">{cell(point.ev)}</td><td data-label="Gastado" className="num">{cell(point.ac)}</td></tr>)}</tbody></table>{more}</> : <p className="nothing">Consulta cuánto se acumuló cada semana o cada día, hasta el {dayLong(points.at(-1)!.date)}.</p>}</section></>}
  </>;
}
