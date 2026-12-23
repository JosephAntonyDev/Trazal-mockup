import {addDays, duration, isDay, parseDay, today} from './dates.ts';
import {money, plain, plural, quantity as quantityText} from './format.ts';
import {CENTRAL, classify, DIRECT, FIELD, INCOME_CATEGORIES, UNCLASSIFIED, composeCategory, rubricsFor} from './flow.ts';
import {budgetTotals, conceptTotal, distributeDaily, effectiveAmounts, fail, freezeProject, newId, recordProgress, roundMoney, saveConcept, saveExpense, saveIncome} from './project.ts';
import type {CashEntry, Concept, Day, Expense, ProgramEdit, Project} from './types.ts';

export interface Book {name: string; sheets: {name: string; data: unknown[][]}[]}
export interface ReadProgress {code: string; date: Day; quantity: number; note: string}
export interface ImportResult {
  name: string; type: string; scope: string; start: Day | ''; end: Day | ''; iva: number | null;
  concepts: Concept[]; progress: ReadProgress[]; incomes: CashEntry[]; expenses: Expense[];
  files: {name: string; found: string}[];
  /** Lo que se corrigió o conviene revisar. */
  warnings: string[];
}

const COLUMNS = {
  code: /^(clave|codigo|no\.?|num\.?|partida)$/,
  description: /^(concepto|descripcion|concepto de obra|descripcion del concepto|trabajo)/,
  unit: /^(unidad|unid\.?|u\.?|um|u\. ?m\.?)$/,
  quantity: /^(cantidad|cant\.?|volumen)/,
  price: /^(p\.? ?u\.?|p\.? ?unitario|precio)/,
  amount: /^(importe|monto|total)/,
  start: /^(inicio|comienzo|fecha de inicio)/,
  end: /^(termino|fin$|fin |fecha de termino|fecha final)/,
  date: /^(fecha|dia)$/,
  total: /^(acumulado|avance acumulado|cantidad acumulada)/,
  executed: /^ejecutado/,
  planned: /^programado/,
  category: /^(rubro|categoria)/,
  group: /^clasificacion/,
  iva: /^iva ?%|^iva \(%\)|^% ?iva/,
  note: /^(observacion|nota)/,
} as const;
type Column = keyof typeof COLUMNS;
type Header = Partial<Record<Column, number>>;

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim();
function number(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const clean = text(value).replace(/[$\s,%]/g, '');
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
}
function day(value: unknown): Day | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  if (typeof value === 'number' && value > 20_000 && value < 80_000) return addDays('1899-12-30', Math.floor(value));
  return typeof value === 'string' ? parseDay(value) : null;
}

function readHeader(row: unknown[]): Header {
  const header: Header = {};
  row.forEach((cell, index) => {
    if (typeof cell !== 'string') return;
    const label = plain(cell).trim();
    const column = (Object.keys(COLUMNS) as Column[]).find(name => header[name] === undefined && COLUMNS[name].test(label));
    if (column) header[column] = index;
  });
  return header;
}
const has = (header: Header, ...columns: Column[]) => columns.every(column => header[column] !== undefined);
type Kind = 'concepts' | 'progressGrid' | 'progress' | 'schedule' | 'movements' | 'curve';
function kindOf(header: Header): Kind | null {
  if (has(header, 'date', 'planned')) return 'curve';
  if (has(header, 'date', 'code', 'total')) return 'progress';
  if (has(header, 'date', 'code', 'quantity')) return 'schedule';
  if (has(header, 'date', 'description', 'amount')) return 'movements';
  if (has(header, 'description', 'quantity') && (has(header, 'price') || has(header, 'amount'))) return has(header, 'executed') ? 'progressGrid' : 'concepts';
  return null;
}

function category(group: string, rubric: string): string {
  const name = plain(group), item = rubric.trim();
  if (classify(item) !== UNCLASSIFIED) return item;
  const target = name.includes('central') ? CENTRAL : name.includes('campo') ? FIELD : name.includes('directo') ? DIRECT : '';
  const known = target && rubricsFor(target).find(option => plain(option) === plain(item.split(' · ')[0]));
  if (known) try { return composeCategory(target, known, item.split(' · ')[1] ?? ''); } catch { /* Se clasifica después. */ }
  return rubricsFor(UNCLASSIFIED).find(option => plain(option) === plain(item)) ?? (item || 'Otros gastos');
}

/** Reconoce cada hoja por sus encabezados, sin importar el nombre del archivo ni el orden. */
export function readBooks(books: Book[]): ImportResult {
  const result: ImportResult = {name: '', type: '', scope: '', start: '', end: '', iva: null, concepts: [], progress: [], incomes: [], expenses: [], files: [], warnings: []};
  const progress = new Map<string, ReadProgress>(), byKey = new Map<string, Concept>();
  const schedule = new Map<string, {date: Day; quantity: number; amount: number}[]>();
  let repeated = 0, curveTotal: number | null = null;
  for (const book of books) {
    const found = new Set<string>();
    for (const sheet of book.sheets) {
      const rows = sheet.data;
      for (const row of rows.slice(0, 60)) {
        const label = plain(text(row[0])).replace(/:$/, ''), value = row[1];
        if (row.length > 6 && row.slice(2).some(cell => text(cell))) continue;
        if (!result.name && /^(obra|nombre de la obra|proyecto)$/.test(label)) result.name = text(value);
        else if (!result.type && /^tipo( de obra)?$/.test(label)) result.type = text(value);
        else if (!result.scope && /^(alcance|dimensiones)/.test(label)) result.scope = text(value);
        else if (!result.start && /^inicio/.test(label)) result.start = day(value) ?? '';
        else if (!result.end && /^termino/.test(label)) result.end = day(value) ?? '';
        else if (result.iva === null && /^iva/.test(label)) { const rate = number(value); if (rate !== null && rate <= 100) result.iva = rate > 0 && rate < 1 ? rate * 100 : rate; }
      }
      const index = rows.findIndex(row => kindOf(readHeader(row)) !== null);
      if (index < 0) continue;
      const header = readHeader(rows[index]), kind = kindOf(header)!, body = rows.slice(index + 1);
      const cell = (row: unknown[], column: Column) => header[column] === undefined ? null : row[header[column]!];
      const dates = rows[index].map((value, column) => ({column, date: day(value)})).filter((item): item is {column: number; date: Day} => !!item.date);
      if (kind === 'curve') {
        found.add('Curva S (solo para comparar)');
        curveTotal = Math.max(0, ...body.map(row => number(cell(row, 'planned')) ?? 0));
        continue;
      }
      if (kind === 'concepts' || kind === 'progressGrid') {
        const seen = new Map<string, number>();
        for (const row of body) {
          const description = text(cell(row, 'description')), amount = number(cell(row, 'quantity'));
          const total = number(cell(row, 'amount')), quoted = number(cell(row, 'price'));
          if (!description || amount === null || amount <= 0 || quoted === null && total === null) continue;
          const own = text(cell(row, 'code')) || `C-${String(byKey.size + 1).padStart(3, '0')}`;
          const turn = (seen.get(plain(own)) ?? 0) + 1, code = turn > 1 ? `${own}-${turn}` : own;
          seen.set(plain(own), turn);
          if (kind === 'progressGrid') {
            let done = 0;
            for (const {column, date} of dates) {
              const value = number(row[column]);
              if (value && value > 0) { done = Math.round((done + value) * 10_000) / 10_000; const key = `${plain(code)}|${date}`; if (!progress.has(key)) progress.set(key, {code, date, quantity: done, note: ''}); }
            }
            continue;
          }
          const daily = dates.map(({column, date}) => ({date, quantity: number(row[column]) ?? 0})).filter(item => item.quantity > 0);
          const complete = daily.length > 0 && Math.abs(daily.reduce((sum, item) => sum + item.quantity, 0) - amount) < 0.001;
          const start = day(cell(row, 'start')) ?? daily[0]?.date ?? '', end = day(cell(row, 'end')) ?? daily.at(-1)?.date ?? '';
          const existing = byKey.get(plain(code));
          if (existing) {
            if (!existing.start && start && end) Object.assign(existing, {start, end});
            if (!existing.daily && complete) existing.daily = daily;
            continue;
          }
          if (turn > 1) repeated++;
          const price = quoted ?? Math.round(total! / amount * 10_000) / 10_000;
          const concept: Concept = {id: newId(), code, description, unit: text(cell(row, 'unit')) || 'lote', quantity: amount, price, pricing: 'quoted', indirect: 0, profit: 0, charges: 0, start, end, ...(complete ? {daily} : {})};
          if (end && start > end) { concept.start = end; concept.end = start; result.warnings.push(`${code}: el inicio estaba después del término; se intercambiaron.`); }
          byKey.set(plain(code), concept);
        }
        found.add(kind === 'concepts' ? 'Conceptos' : 'Avance real');
        continue;
      }
      if (kind === 'progress') {
        for (const row of body) {
          const date = day(cell(row, 'date')), code = text(cell(row, 'code')), amount = number(cell(row, 'total'));
          if (date && code && amount) progress.set(`${plain(code)}|${date}`, {code, date, quantity: amount, note: text(cell(row, 'note'))});
        }
        found.add('Avance real');
        continue;
      }
      if (kind === 'schedule') {
        for (const row of body) {
          const date = day(cell(row, 'date')), code = plain(text(cell(row, 'code')));
          if (!date || !code) continue;
          if (!schedule.has(code)) schedule.set(code, []);
          schedule.get(code)!.push({date, quantity: number(cell(row, 'quantity')) ?? 0, amount: number(cell(row, 'amount')) ?? 0});
        }
        found.add('Reparto por día');
        continue;
      }
      const incomes = /cobro|ingreso|entrada/.test(plain(sheet.name)) || body.some(row => INCOME_CATEGORIES.includes(text(cell(row, 'category'))));
      for (const row of body) {
        const date = day(cell(row, 'date')), amount = number(cell(row, 'amount')), label = text(cell(row, 'description'));
        if (!date || !amount || amount <= 0 || !label) continue;
        const base = {id: newId(), date, label, amount: roundMoney(amount), iva: number(cell(row, 'iva')) ?? 0};
        if (incomes) result.incomes.push({...base, kind: 'income', category: INCOME_CATEGORIES.find(option => plain(option) === plain(text(cell(row, 'category')))) ?? (/anticipo/i.test(label) ? 'Anticipo' : 'Estimación cobrada')});
        else result.expenses.push({...base, conceptId: '', quantity: 0, unit: '', category: category(text(cell(row, 'group')), text(cell(row, 'category')))});
      }
      found.add(incomes ? 'Cobros' : 'Gastos');
    }
    result.files.push({name: book.name, found: [...found].join(' · ') || 'No se reconoció su contenido'});
  }
  for (const [code, days] of schedule) {
    const concept = byKey.get(code);
    if (!concept) continue;
    const daily = days.filter(item => item.quantity > 0).map(({date, quantity}) => ({date, quantity}));
    if (!concept.start && days.length) Object.assign(concept, {start: days.map(item => item.date).sort()[0], end: days.map(item => item.date).sort().at(-1)!});
    if (!concept.daily && Math.abs(daily.reduce((sum, item) => sum + item.quantity, 0) - concept.quantity) < 0.001) concept.daily = daily;
    // Solo se guarda el dinero aparte cuando no sigue a las cantidades.
    const amounts = days.filter(item => item.amount > 0).map(({date, amount}) => ({date, amount: roundMoney(amount)}));
    const own = effectiveAmounts({...concept, amounts: undefined}).filter(item => item.amount > 0);
    if (concept.daily && roundMoney(amounts.reduce((sum, item) => sum + item.amount, 0)) === conceptTotal(concept) && JSON.stringify(amounts) !== JSON.stringify(own)) concept.amounts = amounts;
  }
  result.concepts = [...byKey.values()];
  const known = new Set(byKey.keys());
  result.progress = [...progress.values()].filter(entry => !known.size || known.has(plain(entry.code))).sort((a, b) => a.date.localeCompare(b.date));
  const dated = result.concepts.filter(concept => concept.start);
  const first = dated.map(concept => concept.start).sort()[0], last = dated.map(concept => concept.end).sort().at(-1);
  if (first && (!result.start || result.start > first)) { if (result.start) result.warnings.push('El inicio de la obra era posterior a su primer concepto; se ajustó.'); result.start = first; }
  if (last && (!result.end || result.end < last)) { if (result.end) result.warnings.push('El término de la obra era anterior a su último concepto; se ajustó.'); result.end = last; }
  if (repeated) result.warnings.push(`${plural(repeated, 'clave repetida se guardó', 'claves repetidas se guardaron')} con «-2» al final.`);
  if (curveTotal !== null && result.concepts.length) {
    const budget = roundMoney(result.concepts.reduce((sum, concept) => sum + conceptTotal(concept), 0));
    if (Math.abs(budget - curveTotal) > 1) result.warnings.push(`La Curva S del Excel termina en ${money(curveTotal)} y los conceptos suman ${money(budget)}.`);
  }
  if (!result.name) result.name = books[0]?.name.replace(/\.xlsx$/i, '') ?? '';
  return result;
}

export interface Selection {concepts: Set<string>; progress: boolean; incomes: boolean; expenses: boolean}

/** Agrega lo elegido a una obra. Devuelve también lo que no pudo entrar y por qué. */
export function applyImport(project: Project, result: ImportResult, selection: Selection, edit?: ProgramEdit): {project: Project; skipped: string[]; added: {concepts: number; progress: number; incomes: number; expenses: number}} {
  let next = project;
  const skipped: string[] = [], added = {concepts: 0, progress: 0, incomes: 0, expenses: 0};
  const attempt = (label: string, action: () => Project, key: keyof typeof added) => {
    try { next = action(); added[key]++; } catch (error) { skipped.push(`${label}: ${(error as Error).message}`); }
  };
  for (const concept of result.concepts.filter(item => selection.concepts.has(item.id))) {
    const inside = concept.start && concept.end && isDay(project.start) && concept.start >= project.start && concept.end <= project.end;
    const dated = inside ? concept : {...concept, start: project.start, end: project.end, daily: undefined, amounts: undefined};
    attempt(concept.code, () => {
      const saved = saveConcept(next, dated, edit), stored = saved.concepts.at(-1)!;
      return concept.daily && inside ? {...saved, concepts: [...saved.concepts.slice(0, -1), {...stored, daily: concept.daily, ...(concept.amounts ? {amounts: concept.amounts} : {})}]} : saved;
    }, 'concepts');
  }
  // Importar es un solo cambio en el historial, no uno por concepto.
  if (added.concepts && project.baseline) {
    const last = next.changes!.at(-1)!, total = importTotal(next.concepts.slice(-added.concepts));
    next = {...next, changes: [...project.changes ?? [], {...last, action: 'Conceptos importados', detail: `${plural(added.concepts, 'concepto', 'conceptos')} desde Excel por ${money(total)}`}]};
  }
  if (selection.progress && result.progress.length) {
    if (!next.baseline) try {
      next = freezeProject({...next, concepts: next.concepts.map(concept => concept.daily?.length ? concept : {...concept, daily: distributeDaily(concept.quantity, concept.start, concept.end)})});
    } catch (error) { skipped.push(`Avance real: ${(error as Error).message}`); }
    const orphans = new Map<string, number>();
    if (next.baseline) for (const entry of result.progress) {
      const concept = next.concepts.find(item => plain(item.code) === plain(entry.code));
      if (!concept) { orphans.set(entry.code, (orphans.get(entry.code) ?? 0) + 1); continue; }
      attempt(`${entry.code} (${quantityText(entry.quantity)})`, () => recordProgress(next, {conceptId: concept.id, date: entry.date, quantity: entry.quantity, note: entry.note}), 'progress');
    }
    for (const [code, count] of orphans) skipped.push(`${code}: ${plural(count, 'avance', 'avances')} sin importar, porque ese concepto no está en la obra.`);
  }
  if (selection.incomes) for (const entry of result.incomes) attempt(entry.label, () => saveIncome(next, {...entry, id: newId()}), 'incomes');
  if (selection.expenses) for (const entry of result.expenses) attempt(entry.label, () => saveExpense(next, {...entry, id: newId()}), 'expenses');
  return {project: next, skipped, added};
}

export function createFromImport(result: ImportResult, fields: Pick<Project, 'name' | 'type' | 'dimensions' | 'start' | 'end' | 'iva'>, selection: Selection) {
  if (!fields.name.trim()) fail('Escribe el título de la obra.');
  if (!isDay(fields.start) || !isDay(fields.end) || fields.end < fields.start) fail('Revisa el inicio y el término de la obra.');
  if (duration(fields.start, fields.end) > 3660) fail('La obra puede durar hasta 10 años.');
  const outcome = applyImport({id: newId(), ...fields, name: fields.name.trim(), concepts: [], progress: [], expenses: [], notes: [], cash: []}, result, selection);
  if (!outcome.project.concepts.length) fail('Elige al menos un concepto para crear la obra.');
  return outcome;
}
export const importTotal = (concepts: Concept[]) => budgetTotals({concepts, iva: null}).subtotal;
export const defaultPeriod = (): {start: Day; end: Day} => ({start: today(), end: addDays(today(), 89)});
