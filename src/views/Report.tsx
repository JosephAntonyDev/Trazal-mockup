import {ArrowLeft, Printer} from 'lucide-react';
import {today} from '../core/dates.ts';
import {cashFlow} from '../core/flow.ts';
import {dayLong, dayText, money, percent, periodText, share, signedMoney} from '../core/format.ts';
import {budgetTotals, conceptRow, conceptTotal, projectMetrics, roundMoney, STATUS_LABEL} from '../core/project.ts';
import {curveReading} from '../core/reading.ts';
import type {Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {CurveChart, CurveLegend} from '../ui/CurveChart.tsx';
import {Button} from '../ui/kit.tsx';

/** Hoja carta lista para imprimir o guardar como PDF desde el navegador. */
export function ReportView({work}: {work: Project}) {
  const {cut, go, profile} = useStore(), metrics = projectMetrics(work, cut), totals = budgetTotals(work), flow = cashFlow(work, cut), facts: [string, string, string][] = [
    ['Programado', money(metrics.pv), percent(share(metrics.pv, metrics.bac))], ['Ejecutado', money(metrics.ev), percent(share(metrics.ev, metrics.bac))], ['Gastado sin IVA', money(metrics.ac), percent(share(metrics.ac, metrics.bac))], ['Presupuesto sin IVA', money(totals.subtotal), totals.total === null ? 'IVA por definir' : `${money(totals.total)} con IVA`],
    ['Diferencia contra el programa', signedMoney(roundMoney(metrics.ev - metrics.pv)), metrics.spi === null ? 'SPI —' : `SPI ${metrics.spi.toFixed(2)}`], ['Costo final estimado', metrics.eac === null ? '—' : money(metrics.eac), metrics.cpi === null ? 'CPI —' : `CPI ${metrics.cpi.toFixed(2)}`], ['Término estimado', metrics.finish ? dayText(metrics.finish) : '—', `Programado: ${dayText(work.end)}`], ['Saldo con IVA', money(flow.net), `Cobrado ${money(flow.collected)}`]];
  return <><div className="report-bar"><Button icon={ArrowLeft} onClick={() => go('curva')}>Volver a Curva S</Button><span className="muted">En la ventana de impresión elige «Guardar como PDF».</span><Button tone="primary" icon={Printer} onClick={() => print()}>Imprimir o guardar PDF</Button></div>
    <article className="report"><header><img src="/brand/horizontal-mono.svg" alt="Trazal"/><p>Reporte de obra<br/><strong>Corte al {dayLong(cut)}</strong></p></header>
      <h1>{work.name}</h1><p className="report-sub">{work.type}{work.dimensions && ` · ${work.dimensions}`}<br/>{periodText(work.start, work.end)}{profile.company && ` · ${profile.company}`}</p><p className="report-verdict">{curveReading(metrics)}</p>
      <dl className="report-facts">{facts.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>)}</dl>
      {(metrics.hasProgram || metrics.hasExpenses) && <section className="report-chart"><h2>Curva S</h2><CurveLegend metrics={metrics}/><CurveChart project={work} cut={cut} metrics={metrics} height={270} compact/></section>}
      <section><h2>Avance por concepto</h2><table><thead><tr><th>Clave</th><th>Concepto</th><th className="num">Importe</th><th className="num">Programa</th><th className="num">Ejecutado</th><th>Estado</th></tr></thead><tbody>{work.concepts.map(concept => { const row = conceptRow(work, concept, cut); return <tr key={concept.id}><td>{concept.code}</td><td>{concept.description}</td><td className="num">{money(conceptTotal(concept))}</td><td className="num">{percent(share(row.plannedAmount, conceptTotal(concept)))}</td><td className="num">{percent(share(row.executed, concept.quantity))}</td><td>{work.baseline ? STATUS_LABEL[row.status] : 'En borrador'}</td></tr>; })}</tbody><tfoot><tr><td colSpan={2}>Total sin IVA</td><td className="num">{money(totals.subtotal)}</td><td className="num">{percent(share(metrics.pv, metrics.bac))}</td><td className="num">{percent(share(metrics.ev, metrics.bac))}</td><td/></tr></tfoot></table></section>
      <footer>Generado con Trazal el {dayText(today())}. Las estimaciones suponen que la obra sigue al ritmo de la fecha de corte.</footer></article></>;
}
