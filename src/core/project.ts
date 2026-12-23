import {addDays, daysBetween, duration, eachDay, isDay, today} from './dates.ts';
import {dayText, money, plural, quantity as quantityText} from './format.ts';
import type {CashEntry, Concept, Day, Expense, Progress, Project, ProgramEdit, Resource} from './types.ts';

export const WORK_TYPES = ['Caminos y carreteras', 'Agua potable y drenaje', 'Escuelas', 'Electrificación', 'Edificación', 'Otra obra civil'];
const MAX_DAYS = 3660;
const EPSILON = 0.00005;

export const fail = (message: string): never => { throw new Error(message); };
/** randomUUID solo existe en https y localhost; la demo también se abre por red local o como archivo. */
export const newId = (): string => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
export const roundMoney = (value: number) => Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100;
const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10_000) / 10_000;
const finite = (value: unknown, min = 0): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min;
const filled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const sum = <T>(items: readonly T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0);

// ── Presupuesto ──────────────────────────────────────────────────────────────

export function conceptTotal(concept: Pick<Concept, 'quantity' | 'price' | 'pricing' | 'indirect' | 'profit' | 'charges'>): number {
  const factor = concept.pricing === 'build' ? 1 + (concept.indirect + concept.profit + concept.charges) / 100 : 1;
  return roundMoney(concept.quantity * concept.price * factor);
}
/** Precio integrado sin IVA, también en conceptos que se compusieron desde el costo directo. */
export const unitPriceOf = (concept: Concept) => concept.pricing === 'build' && concept.quantity > 0 ? round4(conceptTotal(concept) / concept.quantity) : concept.price;

export function budgetTotals(project: Pick<Project, 'concepts' | 'iva'>): {subtotal: number; tax: number | null; total: number | null} {
  const subtotal = roundMoney(sum(project.concepts, conceptTotal));
  if (project.iva === null) return {subtotal, tax: null, total: null};
  const tax = roundMoney(subtotal * project.iva / 100);
  return {subtotal, tax, total: roundMoney(subtotal + tax)};
}

// ── Programa ─────────────────────────────────────────────────────────────────

/** Reparto parejo con cuatro decimales; el último día lleva el ajuste. */
export function distributeDaily(amount: number, start: Day, end: Day): {date: Day; quantity: number}[] {
  if (!isDay(start) || !isDay(end) || end < start) fail('Revisa las fechas del programa.');
  const count = duration(start, end);
  if (count > MAX_DAYS) fail('Elige un período de hasta 10 años.');
  const each = Math.floor(amount / count * 10_000 + 1e-7) / 10_000;
  return eachDay(start, end)
    .map((date, index) => ({date, quantity: index === count - 1 ? round4(amount - each * (count - 1)) : each}))
    .filter(day => day.quantity > 0);
}

/** Reparto de dinero en centavos exactos; los que sobran van a los últimos días. */
export function distributeMoney(amount: number, start: Day, end: Day): {date: Day; amount: number}[] {
  if (!isDay(start) || !isDay(end) || end < start) fail('Revisa las fechas del programa.');
  const cents = Math.round(amount * 100), count = duration(start, end), each = Math.floor(cents / count), extra = cents % count;
  return eachDay(start, end)
    .map((date, index) => ({date, amount: (each + (index >= count - extra ? 1 : 0)) / 100}))
    .filter(day => day.amount > 0);
}

export const plannedQuantity = (concept: Concept) => round4(sum(concept.daily ?? [], day => day.quantity));
export const plannedMoney = (concept: Concept) => roundMoney(sum(concept.amounts ?? [], day => day.amount));
export const isPlanComplete = (concept: Concept) => Math.abs(plannedQuantity(concept) - concept.quantity) < EPSILON
  && (!concept.amounts?.length || plannedMoney(concept) === conceptTotal(concept));
export const valueAt = (concept: Concept, done: number) => concept.quantity > 0 ? roundMoney(conceptTotal(concept) * done / concept.quantity) : 0;

/** Dinero programado por día: el reparto propio o, si no hay, el valor de las cantidades. */
export function effectiveAmounts(concept: Concept): {date: Day; amount: number}[] {
  if (concept.amounts?.length) return [...concept.amounts].sort((a, b) => a.date.localeCompare(b.date));
  let done = 0, value = 0;
  return [...concept.daily ?? []].sort((a, b) => a.date.localeCompare(b.date)).map(day => {
    done += day.quantity;
    const next = valueAt(concept, done), amount = roundMoney(next - value);
    value = next;
    return {date: day.date, amount};
  });
}

function checkDays(concept: Concept, days: readonly {date: Day; value: number}[], limit: number, unit: string) {
  const dates = new Set<string>();
  for (const day of days) {
    if (!isDay(day.date) || day.date < concept.start || day.date > concept.end || !finite(day.value) || dates.has(day.date))
      fail('Usa fechas únicas dentro del período del concepto y valores positivos.');
    dates.add(day.date);
  }
  const total = sum(days, day => day.value);
  if (total > limit + EPSILON) fail(`El reparto de ${concept.code} suma ${quantityText(round4(total))} y no puede pasar de ${quantityText(limit)} ${unit}.`);
}

export function validateConcept(project: Project, concept: Concept): Concept {
  if (!filled(concept.id) || !filled(concept.code) || !filled(concept.description) || !filled(concept.unit)) fail('Completa clave, descripción y unidad.');
  if (!finite(concept.quantity, 0.000001) || !finite(concept.price)) fail('La cantidad debe ser mayor que cero y el precio no puede ser negativo.');
  if (!['quoted', 'build'].includes(concept.pricing) || ![concept.indirect, concept.profit, concept.charges].every(value => finite(value) && value <= 100)) fail('Revisa los porcentajes de composición del precio.');
  if (project.concepts.some(other => other.id !== concept.id && other.code.trim().toLowerCase() === concept.code.trim().toLowerCase())) fail('Esta clave ya existe en la obra. Usa una clave única.');
  const undated = concept.start === '' && concept.end === '' && !project.baseline && !concept.daily;
  if (!undated) {
    if (!isDay(concept.start) || !isDay(concept.end)) fail('Indica el inicio y el fin planeados.');
    if (concept.end < concept.start) fail('El fin planeado no puede ser antes que el inicio planeado.');
    if (!isDay(project.start) || !isDay(project.end) || concept.start < project.start || concept.end > project.end) fail(`Las fechas de ${concept.code} deben quedar dentro del período de la obra.`);
  }
  if (concept.daily) checkDays(concept, concept.daily.map(day => ({date: day.date, value: day.quantity})), concept.quantity, concept.unit);
  if (concept.amounts) checkDays(concept, concept.amounts.map(day => ({date: day.date, value: day.amount})), conceptTotal(concept), 'pesos');
  return concept;
}

// ── Cambios al programa fijo ─────────────────────────────────────────────────

function record(project: Project, edit: ProgramEdit | undefined, action: string, detail: string): Project {
  if (!project.baseline) return project;
  if (!edit) return fail('El programa está fijo. Confirma el cambio para continuar.');
  if (!filled(edit.author)) fail('Escribe quién hace el cambio para dejarlo en el historial.');
  const change = {id: newId(), at: new Date().toISOString(), author: edit.author.trim(), action, detail, reason: edit.reason.trim()};
  return {...project, baseline: {...project.baseline, subtotal: budgetTotals(project).subtotal}, changes: [...project.changes ?? [], change]};
}

const differences = (before: Concept, after: Concept) => [
  before.code !== after.code && `clave ${before.code} → ${after.code}`,
  before.description !== after.description && 'descripción',
  before.unit !== after.unit && `unidad ${before.unit} → ${after.unit}`,
  before.quantity !== after.quantity && `cantidad ${quantityText(before.quantity)} → ${quantityText(after.quantity)}`,
  unitPriceOf(before) !== unitPriceOf(after) && `precio ${money(unitPriceOf(before))} → ${money(unitPriceOf(after))}`,
  before.start !== after.start && `inicio ${dayText(before.start)} → ${dayText(after.start)}`,
  before.end !== after.end && `fin ${dayText(before.end)} → ${dayText(after.end)}`,
].filter(Boolean).join(', ');

/** Agrega o edita un concepto. Si cambian sus fechas o cantidad, su reparto se rehace solo. */
export function saveConcept(project: Project, input: Concept, edit?: ProgramEdit): Project {
  const before = project.concepts.find(concept => concept.id === input.id);
  let concept = {...input, code: input.code.trim(), description: input.description.trim(), unit: input.unit.trim()};
  const moved = !before || before.start !== concept.start || before.end !== concept.end;
  const resized = !before || before.quantity !== concept.quantity;
  if (before && conceptTotal(before) !== conceptTotal(concept) || before && moved) concept = {...concept, amounts: undefined};
  if (concept.start && (project.baseline || before?.daily) && (moved || resized)) concept = {...concept, daily: distributeDaily(concept.quantity, concept.start, concept.end)};
  validateConcept(project, concept);
  if (project.baseline && conceptTotal(concept) <= 0) fail('Un programa fijo necesita precio en todos sus conceptos.');
  const done = executedAt(project, concept, '9999-12-31', before);
  if (concept.quantity + EPSILON < done) fail(`Ya se ejecutaron ${quantityText(done)} ${concept.unit}. La cantidad no puede ser menor.`);
  // El avance es una cantidad medida: si cambia lo contratado, cambia su porcentaje.
  const progress = !before || !resized ? project.progress : project.progress.map(entry => {
    if (entry.conceptId !== concept.id) return entry;
    const measured = entry.quantity ?? before.quantity * entry.percent / 100;
    return {...entry, quantity: measured, percent: Math.min(100, measured / concept.quantity * 100)};
  });
  const concepts = before ? project.concepts.map(other => other.id === concept.id ? concept : other) : [...project.concepts, concept];
  const detail = before ? `${concept.code}: ${differences(before, concept) || 'sin cambios visibles'}` : `${concept.code}: ${quantityText(concept.quantity)} ${concept.unit} por ${money(conceptTotal(concept))}`;
  return record({...project, concepts, progress}, edit, before ? 'Concepto editado' : 'Concepto agregado', detail);
}

export function removeConcept(project: Project, conceptId: string, edit?: ProgramEdit): Project {
  const concept = project.concepts.find(item => item.id === conceptId) ?? fail('Ese concepto ya no está en la obra.');
  if (project.baseline && project.concepts.length === 1) fail('Un programa fijo no puede quedarse sin conceptos.');
  const removed = project.progress.filter(entry => entry.conceptId === conceptId).length;
  return record({
    ...project,
    concepts: project.concepts.filter(item => item.id !== conceptId),
    progress: project.progress.filter(entry => entry.conceptId !== conceptId),
    expenses: project.expenses.map(expense => expense.conceptId === conceptId ? {...expense, conceptId: ''} : expense),
  }, edit, 'Concepto eliminado', `${concept.code}: ${money(conceptTotal(concept))}${removed ? ` y ${plural(removed, 'avance registrado', 'avances registrados')}` : ''}`);
}

export function savePlan(project: Project, conceptId: string, daily: Concept['daily'], edit?: ProgramEdit): Project {
  const concept = project.concepts.find(item => item.id === conceptId) ?? fail('Selecciona un concepto.');
  const next = {...concept, daily: [...daily ?? []].filter(day => day.quantity > 0).sort((a, b) => a.date.localeCompare(b.date))};
  validateConcept(project, next);
  if (project.baseline && !isPlanComplete(next)) fail(`En un programa fijo el reparto debe completar ${quantityText(concept.quantity)} ${concept.unit}.`);
  return record(replaceConcept(project, next), edit, 'Cantidades redistribuidas', `${concept.code}: ${plural(next.daily.length, 'día', 'días')} con trabajo`);
}

export function saveAmounts(project: Project, conceptId: string, amounts: Concept['amounts'], edit?: ProgramEdit): Project {
  const concept = project.concepts.find(item => item.id === conceptId) ?? fail('Selecciona un concepto.');
  const next = {...concept, amounts: amounts?.length ? [...amounts].filter(day => day.amount > 0).sort((a, b) => a.date.localeCompare(b.date)) : undefined};
  validateConcept(project, next);
  if (project.baseline && !isPlanComplete(next)) fail(`En un programa fijo el reparto debe completar ${money(conceptTotal(concept))}.`);
  return record(replaceConcept(project, next), edit, 'Importes redistribuidos', `${concept.code}: ${next.amounts ? plural(next.amounts.length, 'fecha', 'fechas') : 'siguen a las cantidades'}`);
}

const replaceConcept = (project: Project, concept: Concept): Project => ({...project, concepts: project.concepts.map(other => other.id === concept.id ? concept : other)});

/** Reparte de forma pareja los conceptos que aún no tienen su reparto completo. */
export const distributePending = (project: Project): Project => ({
  ...project,
  concepts: project.concepts.map(concept => !concept.start || isPlanComplete(concept) ? concept : {...concept, daily: distributeDaily(concept.quantity, concept.start, concept.end), amounts: undefined}),
});

export type WorkFields = Pick<Project, 'name' | 'type' | 'dimensions' | 'start' | 'end' | 'iva'>;

export function saveWork(project: Project, fields: WorkFields, edit?: ProgramEdit): Project {
  if (!filled(fields.name)) fail('Escribe el título de la obra.');
  if (!filled(fields.type)) fail('Selecciona un tipo de obra.');
  if (!isDay(fields.start) || !isDay(fields.end)) fail('Indica el inicio y el término de la obra.');
  if (fields.end < fields.start) fail('El término de la obra no puede ser antes que su inicio.');
  if (duration(fields.start, fields.end) > MAX_DAYS) fail('La obra puede durar hasta 10 años.');
  if (fields.iva !== null && (!finite(fields.iva) || fields.iva > 100)) fail('El IVA debe estar entre 0 y 100.');
  const outside = project.concepts.filter(concept => concept.start && (concept.start < fields.start || concept.end > fields.end));
  if (outside.length) fail(`Hay conceptos fuera de esas fechas: ${outside.slice(0, 3).map(concept => concept.code).join(', ')}${outside.length > 3 ? ` y ${outside.length - 3} más` : ''}. Ajusta primero sus fechas.`);
  const next = {...project, ...fields, name: fields.name.trim(), dimensions: fields.dimensions.trim(),
    concepts: project.concepts.map(concept => concept.start ? concept : {...concept, start: fields.start, end: fields.end})};
  const moved = project.start !== fields.start || project.end !== fields.end;
  if (project.baseline && moved) return record(next, edit, 'Fechas de la obra', `${dayText(project.start)} – ${dayText(project.end)} → ${dayText(fields.start)} – ${dayText(fields.end)}`);
  return next;
}

/** Lo que falta para poder fijar el programa. Vacío si ya se puede. */
export function freezeBlockers(project: Project): string[] {
  const issues: string[] = [];
  const list = (concepts: Concept[]) => concepts.slice(0, 3).map(concept => concept.code).join(', ') + (concepts.length > 3 ? '…' : '');
  if (!isDay(project.start) || !isDay(project.end)) issues.push('Define el inicio y el término de la obra.');
  if (!project.concepts.length) issues.push('Agrega al menos un concepto.');
  const free = project.concepts.filter(concept => conceptTotal(concept) <= 0);
  if (free.length) issues.push(`Falta el precio de ${list(free)}.`);
  const pending = project.concepts.filter(concept => !isPlanComplete(concept));
  if (pending.length) issues.push(`Falta repartir ${plural(pending.length, 'concepto', 'conceptos')}: ${list(pending)}.`);
  return issues;
}

export function freezeProject(project: Project): Project {
  if (project.baseline) fail('El programa de esta obra ya está fijo.');
  const [issue] = freezeBlockers(project);
  if (issue) fail(issue);
  project.concepts.forEach(concept => validateConcept(project, concept));
  return {...project, baseline: {approvedAt: new Date().toISOString(), subtotal: budgetTotals(project).subtotal}};
}

// ── Avance real ──────────────────────────────────────────────────────────────

const byDate = (a: Progress, b: Progress) => a.end.localeCompare(b.end);
export const progressOf = (project: Project, conceptId: string) => project.progress.filter(entry => entry.conceptId === conceptId).sort(byDate);
export const quantityOf = (concept: Concept, entry: Progress) => entry.quantity ?? round4(concept.quantity * entry.percent / 100);

function executedAt(project: Project, concept: Concept, cut: Day, reference: Concept = concept): number {
  const entry = progressOf(project, concept.id).filter(item => item.end <= cut).at(-1);
  return entry ? quantityOf(reference, entry) : 0;
}
export const executedQuantity = (project: Project, concept: Concept, cut: Day) => executedAt(project, concept, cut);

export function recordProgress(project: Project, input: {conceptId: string; date: Day; quantity: number; note?: string; id?: string}): Project {
  if (!project.baseline) fail('Primero fija el programa de obra.');
  const concept = project.concepts.find(item => item.id === input.conceptId) ?? fail('Selecciona un concepto de esta obra.');
  if (!isDay(input.date)) fail('Indica la fecha de la medición.');
  if (input.date > today()) fail('El avance no puede registrarse en una fecha futura.');
  if (input.date < project.start) fail(`La obra inicia el ${dayText(project.start)}. Elige esa fecha o una posterior.`);
  const history = progressOf(project, concept.id);
  if (history.some(entry => entry.end === input.date)) fail('Ya hay un avance de este concepto en esa fecha.');
  const previous = history.filter(entry => entry.end < input.date).at(-1), next = history.find(entry => entry.end > input.date);
  const floor = previous ? quantityOf(concept, previous) : 0, ceiling = next ? quantityOf(concept, next) : concept.quantity;
  if (floor >= concept.quantity) fail('Este concepto ya llegó al 100 %. No admite más avance.');
  if (!finite(input.quantity, 0.000001) || input.quantity <= floor) fail(floor ? `El acumulado debe ser mayor que ${quantityText(floor)} ${concept.unit}, lo ya registrado.` : 'Escribe la cantidad ejecutada.');
  if (input.quantity > ceiling + EPSILON) fail(next ? `El ${dayText(next.end)} ya se registraron ${quantityText(ceiling)} ${concept.unit}: no puede ser mayor.` : `No puede pasar de lo contratado: ${quantityText(concept.quantity)} ${concept.unit}.`);
  const entry: Progress = {id: input.id ?? newId(), conceptId: concept.id, start: input.date, end: input.date, quantity: input.quantity,
    percent: Math.min(100, input.quantity / concept.quantity * 100), ...(input.note?.trim() ? {note: input.note.trim()} : {})};
  return {...project, progress: [...project.progress, entry]};
}

export type ConceptStatus = 'late' | 'onTime' | 'ahead' | 'pending' | 'done';
export const STATUS_LABEL: Record<ConceptStatus, string> = {late: 'Atrasado', onTime: 'En tiempo', ahead: 'Adelantado', pending: 'Por iniciar', done: 'Terminado'};

export interface ConceptRow {
  concept: Concept;
  executed: number;
  executedAmount: number;
  planned: number;
  plannedAmount: number;
  status: ConceptStatus;
  started: Day | null;
  finished: Day | null;
  /** Ya se midió el 100 %, aunque sea después del corte: no admite más capturas. */
  closed: boolean;
}

export function conceptRow(project: Project, concept: Concept, cut: Day): ConceptRow {
  const history = progressOf(project, concept.id), visible = history.filter(entry => entry.end <= cut);
  const executed = visible.length ? quantityOf(concept, visible.at(-1)!) : 0;
  const planned = round4(sum((concept.daily ?? []).filter(day => day.date <= cut), day => day.quantity));
  const plannedAmount = roundMoney(sum(effectiveAmounts(concept).filter(day => day.date <= cut), day => day.amount));
  const executedAmount = valueAt(concept, executed), done = executed >= concept.quantity - EPSILON;
  const index = plannedAmount > 0 ? executedAmount / plannedAmount : null;
  const status: ConceptStatus = done ? 'done' : !project.baseline ? 'pending'
    : index === null ? executed > 0 ? 'ahead' : 'pending'
    : index < 0.995 ? 'late' : index > 1.005 ? 'ahead' : 'onTime';
  return {concept, executed, executedAmount, planned, plannedAmount, status, started: visible[0]?.end ?? null, finished: done ? visible.at(-1)!.end : null,
    closed: history.length > 0 && quantityOf(concept, history.at(-1)!) >= concept.quantity - EPSILON};
}

// ── Gastos y cobros ──────────────────────────────────────────────────────────

export function saveExpense(project: Project, expense: Expense): Project {
  if (!isDay(expense.date)) fail('Indica la fecha del gasto.');
  if (!filled(expense.label)) fail('Escribe una descripción.');
  if (!filled(expense.category)) fail('Selecciona un rubro.');
  if (!finite(expense.amount, 0.01) || roundMoney(expense.amount) !== expense.amount) fail('Indica un importe positivo con hasta dos decimales.');
  if (!finite(expense.iva) || expense.iva > 100) fail('El IVA debe estar entre 0 y 100.');
  if (!finite(expense.quantity) || typeof expense.unit !== 'string') fail('Revisa la cantidad y la unidad del gasto.');
  if (expense.conceptId && !project.concepts.some(concept => concept.id === expense.conceptId)) fail('Selecciona un concepto de esta obra.');
  return {...project, expenses: upsert(project.expenses, expense)};
}

export function saveIncome(project: Project, entry: CashEntry): Project {
  if (!isDay(entry.date)) fail('Indica la fecha del cobro.');
  if (!filled(entry.label)) fail('Escribe una descripción.');
  if (!finite(entry.amount, 0.01) || roundMoney(entry.amount) !== entry.amount) fail('Indica un importe positivo con hasta dos decimales.');
  if (entry.iva !== undefined && (!finite(entry.iva) || entry.iva > 100)) fail('El IVA debe estar entre 0 y 100.');
  return {...project, cash: upsert(project.cash ?? [], entry)};
}

export function saveResource(project: Project, resource: Resource): Project {
  if (!filled(resource.name)) fail('Escribe el nombre del insumo.');
  return {...project, resources: upsert(project.resources ?? [], resource)};
}

const upsert = <T extends {id: string}>(items: T[], item: T): T[] => items.some(other => other.id === item.id) ? items.map(other => other.id === item.id ? item : other) : [...items, item];

// ── Curva S ──────────────────────────────────────────────────────────────────

export interface CurvePoint {date: Day; pv: number; ev: number | null; ac: number | null}
export interface Metrics {
  bac: number; pv: number; ev: number; ac: number;
  hasProgram: boolean; hasProgress: boolean; hasExpenses: boolean;
  spi: number | null; cpi: number | null;
  /** Costo final si el resto se ejecuta con la eficiencia de hoy. */
  eac: number | null; etc: number | null;
  finish: Day | null;
  finished: boolean;
}

function events(project: Project) {
  const planned = new Map<Day, number>(), earned = new Map<Day, number>(), spent = new Map<Day, number>();
  const add = (map: Map<Day, number>, date: Day, amount: number) => map.set(date, (map.get(date) ?? 0) + amount);
  for (const concept of project.concepts) {
    if (project.baseline) for (const day of effectiveAmounts(concept)) add(planned, day.date, day.amount);
    let value = 0;
    for (const entry of progressOf(project, concept.id)) {
      const next = valueAt(concept, quantityOf(concept, entry));
      add(earned, entry.end, next - value);
      value = next;
    }
  }
  for (const expense of project.expenses) add(spent, expense.date, expense.amount);
  return {planned, earned, spent};
}
const until = (map: Map<Day, number>, cut: Day) => roundMoney([...map].reduce((total, [date, amount]) => date <= cut ? total + amount : total, 0));
const before = (map: Map<Day, number>, cut: Day) => [...map.keys()].some(date => date <= cut);

export function projectMetrics(project: Project, cut: Day): Metrics {
  const {planned, earned, spent} = events(project), bac = budgetTotals(project).subtotal;
  const pv = until(planned, cut), ev = until(earned, cut), ac = until(spent, cut);
  const hasProgram = !!project.baseline, hasProgress = before(earned, cut), hasExpenses = before(spent, cut);
  const spi = hasProgram && hasProgress && pv > 0 ? ev / pv : null, cpi = hasProgram && hasProgress && ac > 0 ? ev / ac : null;
  const eac = cpi ? roundMoney(bac / cpi) : null;
  const finished = bac > 0 && ev >= bac;
  let finish: Day | null = null;
  if (finished) finish = [...earned.keys()].filter(date => date <= cut).sort().at(-1) ?? null;
  else if (spi) {
    const offset = Math.ceil(duration(project.start, project.end) / spi - 1e-9) - 1;
    if (offset < 36_500) finish = addDays(project.start, Math.max(0, offset));
  }
  return {bac, pv, ev, ac, hasProgram, hasProgress, hasExpenses, spi, cpi, eac, etc: eac === null ? null : roundMoney(eac - ac), finish, finished};
}

/** Último día con algo que mostrar: el término de la obra o un movimiento posterior. */
export function lastActivity(project: Project): Day {
  return [project.end, ...project.progress.map(entry => entry.end), ...project.expenses.map(expense => expense.date), ...(project.cash ?? []).map(entry => entry.date)].filter(isDay).sort().at(-1) ?? today();
}

export function projectSeries(project: Project, cut: Day): CurvePoint[] {
  if (!isDay(project.start) || !isDay(project.end)) return [];
  const {planned, earned, spent} = events(project), all = [...planned.keys(), ...earned.keys(), ...spent.keys(), project.start, project.end, cut].sort();
  const first = all[0], last = all.at(-1)!;
  if (daysBetween(first, last) > MAX_DAYS) return [];
  const hasProgress = before(earned, cut), hasExpenses = before(spent, cut);
  let pv = 0, ev = 0, ac = 0;
  // El primer punto en cero deja ver el arranque de cada curva.
  return [addDays(first, -1), ...eachDay(first, last)].map(date => {
    pv += planned.get(date) ?? 0; ev += earned.get(date) ?? 0; ac += spent.get(date) ?? 0;
    return {date, pv: roundMoney(pv), ev: hasProgress && date <= cut ? roundMoney(ev) : null, ac: hasExpenses && date <= cut ? roundMoney(ac) : null};
  });
}

// ── Respaldos ────────────────────────────────────────────────────────────────

/** Comprueba un respaldo completo. También acepta los creados con versiones anteriores del mockup. */
export function validateProjects(input: unknown): {version: 2; projects: Project[]} {
  const file = input as {version?: unknown; projects?: unknown};
  if (!file || file.version !== 2 || !Array.isArray(file.projects)) fail('Este archivo no es un respaldo de obras de Trazal.');
  const ids = new Set<string>();
  for (const project of file.projects as Project[]) {
    const arrays = [project?.concepts, project?.progress, project?.expenses, project?.notes].every(Array.isArray);
    if (!arrays || !filled(project.id) || ids.has(project.id) || !filled(project.name) || !filled(project.type) || typeof project.dimensions !== 'string'
      || !project.notes.every(note => typeof note === 'string') || !(project.iva === null || finite(project.iva) && project.iva <= 100)) fail('El respaldo contiene una obra no válida.');
    const undated = project.start === '' && project.end === '' && !project.baseline;
    if (!undated && !(isDay(project.start) && isDay(project.end) && project.end >= project.start)) fail(`Las fechas de «${project.name}» no son válidas.`);
    ids.add(project.id);
    if (project.reminder && (!isDay(project.reminder.date) || !filled(project.reminder.text))) fail('El recordatorio de plazo no es válido.');
    const own = new Set<string>();
    const unique = (id: unknown) => { if (!filled(id) || own.has(id)) fail(`«${project.name}» tiene registros repetidos.`); own.add(id as string); };
    for (const concept of project.concepts) { unique(concept.id); validateConcept(project, concept); }
    if (project.baseline) {
      if (!Number.isFinite(Date.parse(project.baseline.approvedAt)) || project.baseline.subtotal !== budgetTotals(project).subtotal) fail(`El programa fijo de «${project.name}» no coincide con su presupuesto.`);
      if (project.concepts.some(concept => !isPlanComplete(concept))) fail(`El programa fijo de «${project.name}» está incompleto.`);
    }
    for (const entry of project.progress) {
      unique(entry.id);
      if (!project.concepts.some(concept => concept.id === entry.conceptId) || !isDay(entry.end) || !finite(entry.percent) || entry.percent > 100 + EPSILON) fail(`Revisa los avances de «${project.name}».`);
    }
    for (const expense of project.expenses) { unique(expense.id); saveExpense({...project, expenses: []}, {...expense, amount: roundMoney(expense.amount)}); }
    if (project.cash !== undefined && !Array.isArray(project.cash) || project.changes !== undefined && !Array.isArray(project.changes) || project.resources !== undefined && !Array.isArray(project.resources)) fail('El respaldo contiene una obra no válida.');
    for (const entry of project.cash ?? []) { unique(entry.id); if (!['income', 'payment'].includes(entry.kind)) fail('Revisa los movimientos de efectivo.'); saveIncome({...project, cash: []}, {...entry, amount: roundMoney(entry.amount)}); }
    for (const change of project.changes ?? []) { unique(change.id); if (!filled(change.author) || !filled(change.action) || !Number.isFinite(Date.parse(change.at))) fail('Revisa el historial de cambios.'); }
    for (const resource of project.resources ?? []) unique(resource.id);
  }
  return input as {version: 2; projects: Project[]};
}
