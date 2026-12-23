import writeExcel, {type Sheet} from 'write-excel-file/universal';
import {duration} from './dates.ts';
import {dayText, momentText, percent, share} from './format.ts';
import {baseRubricOf, bondTypeOf, cashFlow, classify, incomeCategory, monthlyFlow, taxOf, totalOf} from './flow.ts';
import {budgetTotals, conceptRow, conceptTotal, effectiveAmounts, progressOf, projectMetrics, projectSeries, quantityOf, STATUS_LABEL, unitPriceOf, valueAt} from './project.ts';
import {curveReading, workReading} from './reading.ts';
import type {Day, Project} from './types.ts';

type Style = {fontWeight?: 'bold'; fontSize?: number; textColor?: `#${string}`; backgroundColor?: `#${string}`; align?: 'left' | 'center' | 'right'; alignVertical?: 'top' | 'center'; wrap?: boolean; format?: string; height?: number; columnSpan?: number; bottomBorderColor?: `#${string}`; bottomBorderStyle?: 'thin' | 'medium'};
type Cell = (Style & {value?: string | number | Date}) | null;
type Row = Cell[];
type Field = 'text' | 'money' | 'price' | 'quantity' | 'percent' | 'date' | 'month';

const INK = '#282820', YELLOW = '#F5D547', SAND = '#EEEDDF', LINE = '#D9D7C3';
const MONEY = '"$"#,##0.00;[Red]-"$"#,##0.00', FORMATS: Record<Field, string | undefined> = {text: undefined, money: MONEY, price: '"$"#,##0.00##', quantity: '#,##0.####', percent: '0.0%', date: 'dd/mm/yyyy', month: 'mmmm yyyy'};
const asDate = (day: Day) => new Date(`${day}T00:00:00Z`);

function cell(value: string | number | null | undefined, field: Field, extra: Style = {}): Cell {
  const base: Style = {alignVertical: 'top', bottomBorderColor: LINE, bottomBorderStyle: 'thin', ...extra};
  if (value === null || value === undefined || value === '') return {...base};
  if (field === 'date' || field === 'month') return {...base, value: asDate(value as Day), format: FORMATS[field], align: 'left'};
  if (field === 'text') return {...base, value: String(value), wrap: true};
  return {...base, value: value as number, format: FORMATS[field], align: 'right'};
}

interface Column {title: string; field: Field; width: number}
interface Table {name: string; title: string; subtitle: string; columns: Column[]; rows: (string | number | null | undefined)[][]; total?: (string | number | null | undefined)[]; empty: string}

function sheet(project: Project, table: Table): Sheet<Blob> {
  const span = table.columns.length, blank = Array<Cell>(span - 1).fill(null);
  const data: Row[] = [
    [{value: table.title, fontSize: 18, fontWeight: 'bold', textColor: INK, backgroundColor: YELLOW, height: 34, alignVertical: 'center', columnSpan: span}, ...blank],
    [{value: `${project.name} · ${table.subtitle}`, textColor: INK, backgroundColor: SAND, height: 22, alignVertical: 'center', columnSpan: span}, ...blank],
    [],
    table.columns.map(column => ({value: column.title, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: INK, height: 24, alignVertical: 'center', align: ['text', 'date', 'month'].includes(column.field) ? 'left' : 'right'})),
    ...table.rows.map(row => table.columns.map((column, index) => cell(row[index], column.field))),
  ];
  if (!table.rows.length) data.push([{value: table.empty, textColor: '#5F614B', columnSpan: span}, ...blank]);
  if (table.total) data.push(table.columns.map((column, index) => cell(table.total![index], typeof table.total![index] === 'string' ? 'text' : column.field, {fontWeight: 'bold', backgroundColor: YELLOW})));
  return {sheet: table.name, data: data as never, stickyRowsCount: 4, showGridLines: false, orientation: 'landscape', columns: table.columns.map(column => ({width: column.width}))};
}

const col = (title: string, field: Field = 'text', width = field === 'text' ? 18 : 16): Column => ({title, field, width});

function summary(project: Project, cut: Day): Sheet<Blob> {
  const totals = budgetTotals(project), metrics = projectMetrics(project, cut), flow = cashFlow(project, cut);
  const pair = (label: string, value: Cell): Row => [{value: label, textColor: '#5F614B', bottomBorderColor: LINE, bottomBorderStyle: 'thin'}, value];
  const text = (value: string) => cell(value, 'text'), amount = (value: number | null) => value === null ? text('Por definir') : cell(value, 'money', {align: 'left'});
  const block = (title: string): Row => [{value: title, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: INK, columnSpan: 2}, null];
  const data: Row[] = [
    [{value: project.name, fontSize: 18, fontWeight: 'bold', textColor: INK, backgroundColor: YELLOW, height: 36, alignVertical: 'center', columnSpan: 2}, null],
    [{value: workReading(project, metrics).text, textColor: INK, backgroundColor: SAND, height: 24, alignVertical: 'center', columnSpan: 2}, null],
    [],
    block('Datos de la obra'),
    pair('Obra:', text(project.name)), pair('Tipo:', text(project.type)), pair('Alcance:', text(project.dimensions)),
    pair('Inicio:', cell(project.start, 'date')), pair('Término:', cell(project.end, 'date')), pair('IVA %:', project.iva === null ? text('Por definir') : cell(project.iva, 'quantity', {align: 'left'})),
    pair('Programa:', text(project.baseline ? `Fijo desde el ${dayText(project.baseline.approvedAt.slice(0, 10))}` : 'Borrador')), pair('Fecha de corte:', cell(cut, 'date')),
    [],
    block('Presupuesto'),
    pair('Subtotal sin IVA', amount(totals.subtotal)), pair('IVA', amount(totals.tax)), pair('Total', amount(totals.total)),
    [],
    block('Al corte, sin IVA'),
    pair('Programado', amount(metrics.pv)), pair('Ejecutado', amount(metrics.ev)), pair('Gastado', amount(metrics.ac)),
    pair('Avance real', cell(metrics.bac ? metrics.ev / metrics.bac : 0, 'percent', {align: 'left'})),
    pair('Tiempo · SPI', metrics.spi === null ? text('No disponible') : cell(Math.round(metrics.spi * 1000) / 1000, 'quantity', {align: 'left'})),
    pair('Costo · CPI', metrics.cpi === null ? text('No disponible') : cell(Math.round(metrics.cpi * 1000) / 1000, 'quantity', {align: 'left'})),
    pair('Costo final estimado', metrics.eac === null ? text('No disponible') : amount(metrics.eac)), pair('Término estimado', metrics.finish ? cell(metrics.finish, 'date') : text('No disponible')),
    [],
    block('Efectivo al corte, con IVA'),
    pair('Cobrado', amount(flow.collected)), pair('Gastado', amount(flow.paid)), pair('Saldo', amount(flow.net)),
  ];
  return {sheet: 'Resumen', data: data as never, showGridLines: false, columns: [{width: 28}, {width: 70}]};
}

function budget(project: Project): Sheet<Blob> {
  const totals = budgetTotals(project);
  return sheet(project, {
    name: 'Presupuesto', title: 'Presupuesto', subtitle: totals.total === null ? 'IVA por definir' : `IVA ${project.iva} %: $${totals.tax!.toLocaleString('es-MX', {minimumFractionDigits: 2})} · Total: $${totals.total.toLocaleString('es-MX', {minimumFractionDigits: 2})}`, empty: 'Esta obra aún no tiene conceptos.',
    columns: [col('Clave'), col('Concepto', 'text', 58), col('Unidad', 'text', 12), col('Cantidad', 'quantity'), col('P. unitario sin IVA', 'price', 20), col('Importe sin IVA', 'money', 20), col('% de la obra', 'percent', 14), col('Inicio', 'date', 14), col('Término', 'date', 14), col('Días', 'quantity', 10)],
    rows: project.concepts.map(concept => [concept.code, concept.description, concept.unit, concept.quantity, unitPriceOf(concept), conceptTotal(concept), totals.subtotal ? conceptTotal(concept) / totals.subtotal : 0, concept.start, concept.end, concept.start ? duration(concept.start, concept.end) : null]),
    total: ['Subtotal', '', '', null, null, totals.subtotal, totals.subtotal ? 1 : 0, null, null, null],
  });
}

function program(project: Project): Sheet<Blob> {
  return sheet(project, {
    name: 'Reparto por día', title: 'Programa: reparto por día', subtitle: project.baseline ? 'Programa fijo' : 'Borrador', empty: 'Todavía no hay cantidades repartidas.',
    columns: [col('Clave'), col('Concepto', 'text', 58), col('Fecha', 'date', 14), col('Cantidad del día', 'quantity', 18), col('Unidad', 'text', 12), col('Importe del día', 'money', 18)],
    rows: project.concepts.flatMap(concept => {
      const quantities = new Map((concept.daily ?? []).map(day => [day.date, day.quantity])), amounts = new Map(effectiveAmounts(concept).map(day => [day.date, day.amount]));
      return [...new Set([...quantities.keys(), ...amounts.keys()])].sort().map(date => [concept.code, concept.description, date, quantities.get(date) ?? 0, concept.unit, amounts.get(date) ?? 0]);
    }),
  });
}

function advances(project: Project, cut: Day): Sheet<Blob>[] {
  const rows = project.concepts.map(concept => conceptRow(project, concept, cut));
  const entries = project.concepts.flatMap(concept => progressOf(project, concept.id).filter(entry => entry.end <= cut).map(entry => ({concept, entry, done: quantityOf(concept, entry)}))).sort((a, b) => a.entry.end.localeCompare(b.entry.end));
  return [sheet(project, {
    name: 'Avance por concepto', title: 'Avance por concepto', subtitle: `Corte al ${dayText(cut)}`, empty: 'Esta obra aún no tiene conceptos.',
    columns: [col('Clave'), col('Concepto', 'text', 58), col('Estado', 'text', 14), col('Presupuesto', 'money'), col('Programado al corte', 'money', 20), col('Ejecutado al corte', 'money', 20), col('Diferencia', 'money'), col('Avance', 'percent', 12)],
    rows: rows.map(row => [row.concept.code, row.concept.description, STATUS_LABEL[row.status], conceptTotal(row.concept), row.plannedAmount, row.executedAmount, row.executedAmount - row.plannedAmount, row.executed / row.concept.quantity]),
  }), sheet(project, {
    name: 'Registros de avance', title: 'Registros de avance', subtitle: `Hasta el ${dayText(cut)}`, empty: 'Sin avances registrados.',
    columns: [col('Fecha', 'date', 14), col('Clave'), col('Concepto', 'text', 58), col('Acumulado', 'quantity'), col('Unidad', 'text', 12), col('Avance', 'percent', 12), col('Ejecutado sin IVA', 'money', 20), col('Observación', 'text', 40)],
    rows: entries.map(({concept, entry, done}) => [entry.end, concept.code, concept.description, done, concept.unit, done / concept.quantity, valueAt(concept, done), entry.note]),
  })];
}

function curve(project: Project, cut: Day, picture?: Blob): Sheet<Blob> {
  const metrics = projectMetrics(project, cut), points = projectSeries(project, cut).slice(1);
  const base = sheet(project, {
    name: 'Curva S', title: 'Curva S', subtitle: curveReading(metrics), empty: 'Fija el programa para ver la Curva S.',
    columns: [col('Fecha', 'date', 14), col('Programado (PV)', 'money', 20), col('Ejecutado (EV)', 'money', 20), col('Gastado (AC)', 'money', 20), col('% programado', 'percent', 15), col('% ejecutado', 'percent', 15)],
    rows: metrics.hasProgram || metrics.hasExpenses ? points.map(point => [point.date, point.pv, point.ev, point.ac, metrics.bac ? point.pv / metrics.bac : 0, point.ev === null || !metrics.bac ? null : point.ev / metrics.bac]) : [],
  });
  return picture ? {...base, images: [{content: picture, contentType: 'image/png', width: 960, height: 420, dpi: 96, anchor: {row: 5, column: 8}}]} as Sheet<Blob> : base;
}

function movements(project: Project, cut: Day): Sheet<Blob>[] {
  const flow = cashFlow(project, cut), oldest = <T extends {date: Day}>(items: T[]) => [...items].reverse();
  const total = (base: number, tax: number, all: number, before: number) => ['Total', ...Array(before).fill(''), base, null, tax, all];
  return [sheet(project, {
    name: 'Cobros', title: 'Cobros', subtitle: `Hasta el ${dayText(cut)}`, empty: 'Sin cobros registrados.',
    columns: [col('Fecha', 'date', 14), col('Categoría', 'text', 22), col('Descripción', 'text', 50), col('Importe sin IVA', 'money', 18), col('IVA %', 'quantity', 10), col('IVA', 'money'), col('Total', 'money', 18)],
    rows: oldest(flow.incomes).map(entry => [entry.date, incomeCategory(entry), entry.label, entry.amount, entry.iva ?? 0, taxOf(entry), totalOf(entry)]),
    total: flow.incomes.length ? total(flow.collectedBase, flow.collectedTax, flow.collected, 2) : undefined,
  }), sheet(project, {
    name: 'Gastos', title: 'Gastos', subtitle: `Hasta el ${dayText(cut)}`, empty: 'Sin gastos registrados.',
    columns: [col('Fecha', 'date', 14), col('Clasificación', 'text', 22), col('Rubro', 'text', 40), col('Descripción', 'text', 50), col('Importe sin IVA', 'money', 18), col('IVA %', 'quantity', 10), col('IVA', 'money'), col('Total', 'money', 18)],
    rows: oldest(flow.expenses).map(entry => [entry.date, classify(entry.category), [baseRubricOf(entry.category), bondTypeOf(entry.category)].filter(Boolean).join(' · '), entry.label, entry.amount, entry.iva, taxOf(entry), totalOf(entry)]),
    total: flow.expenses.length ? total(flow.paidBase, flow.paidTax, flow.paid, 3) : undefined,
  }), sheet(project, {
    name: 'Flujo por mes', title: 'Flujo de efectivo por mes', subtitle: 'Con IVA', empty: 'Sin movimientos registrados.',
    columns: [col('Mes', 'month', 20), col('Cobrado', 'money', 18), col('Gastado', 'money', 18), col('Neto del mes', 'money', 18), col('Saldo acumulado', 'money', 20)],
    rows: monthlyFlow(project, cut).map(row => [row.month, row.collected, row.paid, row.net, row.balance]),
  })];
}

const history = (project: Project) => sheet(project, {
  name: 'Historial', title: 'Cambios al programa fijo', subtitle: `Avance y gastos no se modifican aquí`, empty: 'El programa no ha tenido cambios desde que se fijó.',
  columns: [col('Fecha y hora', 'text', 24), col('Usuario', 'text', 24), col('Cambio', 'text', 26), col('Detalle', 'text', 60), col('Motivo', 'text', 44)],
  rows: (project.changes ?? []).map(change => [momentText(change.at), change.author, change.action, change.detail, change.reason]),
});

const pack = (sheets: Sheet<Blob>[]) => writeExcel(sheets, {fontFamily: 'Calibri', fontSize: 11}).toBlob();

export const budgetWorkbook = (project: Project) => pack([budget(project)]);
export const curveWorkbook = (project: Project, cut: Day, picture?: Blob) => pack([curve(project, cut, picture), ...advances(project, cut).slice(0, 1)]);
export const workWorkbook = (project: Project, cut: Day, picture?: Blob) => pack([summary(project, cut), budget(project), program(project), ...advances(project, cut), curve(project, cut, picture), ...movements(project, cut), history(project)]);
export const executedText = (ev: number, bac: number) => percent(share(ev, bac));
