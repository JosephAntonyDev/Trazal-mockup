import {fail, roundMoney} from './project.ts';
import type {CashEntry, Day, Expense, Project} from './types.ts';

export const DIRECT = 'Costo directo', CENTRAL = 'Oficina central', FIELD = 'Oficina de campo', UNCLASSIFIED = 'Por clasificar';
export const GROUPS = [DIRECT, CENTRAL, FIELD, UNCLASSIFIED];
export const INCOME_CATEGORIES = ['Anticipo', 'Estimación cobrada'];
export const BONDS = 'Seguros y fianzas', PENALTY = 'Penalización por incumplimiento';
export const BOND_TYPES = ['Fianza de anticipo', 'Fianza de cumplimiento', 'Endoso y vicios ocultos', PENALTY, 'Seguros generales'];
const DIRECT_RUBRICS = ['Materiales', 'Mano de obra', 'Maquinaria', 'Equipo y herramienta menor', 'Subcontratos'];
const OFFICE_RUBRICS = ['Honorarios, sueldos y prestaciones', 'Depreciación, mantenimiento y rentas', 'Servicios', 'Gastos de oficina', BONDS];
const LEGACY_FIELD = 'Gastos de oficina de campo';

export const rubricsFor = (group: string): string[] => group === DIRECT ? DIRECT_RUBRICS : group === CENTRAL ? OFFICE_RUBRICS
  : group === FIELD ? [...OFFICE_RUBRICS, 'Trabajos previos y auxiliares'] : ['Servicios', 'Gastos de oficina', 'Depreciación, mantenimiento y rentas', 'Indirectos', 'Otros gastos'];

/** La categoría guarda clasificación y rubro en un solo texto, igual que en el escritorio. */
export function classify(category: string): string {
  if (DIRECT_RUBRICS.includes(category)) return DIRECT;
  if (category.startsWith('Central · ')) return CENTRAL;
  if (category === LEGACY_FIELD || category.startsWith('Campo · ')) return FIELD;
  return UNCLASSIFIED;
}
export const rubricOf = (category: string) => category === LEGACY_FIELD ? 'Gastos de oficina' : category.replace(/^(Central|Campo) · /, '');
export const baseRubricOf = (category: string) => rubricOf(category).startsWith(`${BONDS} · `) ? BONDS : rubricOf(category);
export const bondTypeOf = (category: string) => rubricOf(category).startsWith(`${BONDS} · `) ? rubricOf(category).slice(BONDS.length + 3) : '';
export function composeCategory(group: string, rubric: string, bond = ''): string {
  if (!GROUPS.includes(group)) fail('Elige la clasificación del gasto.');
  if (!rubric) fail('Selecciona un rubro.');
  if (group === DIRECT || group === UNCLASSIFIED) return rubric;
  if (rubric === BONDS && !BOND_TYPES.includes(bond)) fail('Selecciona el tipo de seguro o fianza.');
  return `${group === CENTRAL ? 'Central' : 'Campo'} · ${rubric}${rubric === BONDS ? ` · ${bond}` : ''}`;
}

export const taxOf = (entry: {amount: number; iva?: number}) => roundMoney(entry.amount * (entry.iva ?? 0) / 100);
export const totalOf = (entry: {amount: number; iva?: number}) => roundMoney(entry.amount + taxOf(entry));
export const incomesOf = (project: Project) => (project.cash ?? []).filter(entry => entry.kind === 'income');
export const legacyPayments = (project: Project) => (project.cash ?? []).filter(entry => entry.kind === 'payment');
export const incomeCategory = (entry: CashEntry) => entry.category && INCOME_CATEGORIES.includes(entry.category) ? entry.category : /anticipo/i.test(entry.label) ? 'Anticipo' : 'Estimación cobrada';

export interface CashFlow {
  incomes: CashEntry[]; expenses: Expense[];
  collectedBase: number; collectedTax: number; collected: number;
  paidBase: number; paidTax: number; paid: number; net: number;
  byGroup: Record<string, number>; byIncome: Record<string, number>; penalties: number;
}

export function cashFlow(project: Project, cut: Day, from: Day | '' = ''): CashFlow {
  const inside = (entry: {date: Day}) => entry.date <= cut && (!from || entry.date >= from);
  const newest = (a: {date: Day}, b: {date: Day}) => b.date.localeCompare(a.date);
  const incomes = incomesOf(project).filter(inside).sort(newest), expenses = project.expenses.filter(inside).sort(newest);
  const add = <T>(items: T[], pick: (item: T) => number) => roundMoney(items.reduce((total, item) => total + pick(item), 0));
  const collectedBase = add(incomes, entry => entry.amount), collectedTax = add(incomes, taxOf);
  const paidBase = add(expenses, entry => entry.amount), paidTax = add(expenses, taxOf);
  return {
    incomes, expenses, collectedBase, collectedTax, collected: roundMoney(collectedBase + collectedTax),
    paidBase, paidTax, paid: roundMoney(paidBase + paidTax), net: roundMoney(collectedBase + collectedTax - paidBase - paidTax),
    byGroup: Object.fromEntries(GROUPS.map(group => [group, add(expenses.filter(entry => classify(entry.category) === group), entry => entry.amount)])),
    byIncome: Object.fromEntries(INCOME_CATEGORIES.map(category => [category, add(incomes.filter(entry => incomeCategory(entry) === category), entry => entry.amount)])),
    penalties: add(expenses.filter(entry => bondTypeOf(entry.category) === PENALTY), entry => entry.amount),
  };
}

export function operatingStatement(flow: CashFlow, sales: number) {
  if (!Number.isFinite(sales) || sales < 0) fail('Escribe las ventas sin IVA, con punto decimal.');
  const gross = roundMoney(sales - flow.byGroup[DIRECT]), overhead = roundMoney(flow.byGroup[CENTRAL] + flow.byGroup[FIELD]);
  const operating = roundMoney(gross - overhead - flow.byGroup[UNCLASSIFIED]);
  return {sales, gross, overhead, operating, grossMargin: sales > 0 ? gross / sales * 100 : null, operatingMargin: sales > 0 ? operating / sales * 100 : null};
}

export function monthlyFlow(project: Project, cut: Day): {month: string; collected: number; paid: number; net: number; balance: number}[] {
  const flow = cashFlow(project, cut), months = new Map<string, {collected: number; paid: number}>();
  const at = (date: Day) => { const key = date.slice(0, 7); if (!months.has(key)) months.set(key, {collected: 0, paid: 0}); return months.get(key)!; };
  for (const entry of flow.incomes) at(entry.date).collected += totalOf(entry);
  for (const entry of flow.expenses) at(entry.date).paid += totalOf(entry);
  let balance = 0;
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, value]) => {
    const net = roundMoney(value.collected - value.paid);
    balance = roundMoney(balance + net);
    return {month: `${month}-01`, collected: roundMoney(value.collected), paid: roundMoney(value.paid), net, balance};
  });
}
