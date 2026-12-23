import assert from 'node:assert/strict';
import test from 'node:test';
import readExcel from 'read-excel-file/universal';
import {addDays, duration, parseDay} from './dates.ts';
import {exampleBooks, exampleWorks, mainExample} from './examples.ts';
import {budgetWorkbook, workWorkbook} from './excel-export.ts';
import {applyImport, createFromImport, readBooks, type Book} from './excel-import.ts';
import {cashFlow, classify, composeCategory, CENTRAL, monthlyFlow, operatingStatement} from './flow.ts';
import {matches, share} from './format.ts';
import {comparePackage, mergePackage, readPackage, writePackage} from './package.ts';
import {budgetTotals, conceptRow, conceptTotal, distributeDaily, distributeMoney, effectiveAmounts, freezeBlockers, freezeProject, projectMetrics, projectSeries, recordProgress, removeConcept, saveAmounts, saveConcept, saveExpense, saveIncome, savePlan, saveWork, unitPriceOf, validateProjects} from './project.ts';
import {curveReading, workReading} from './reading.ts';
import type {Concept, Project} from './types.ts';

const base = (): Project => ({id: 'obra', name: 'Banqueta', type: 'Otra obra civil', dimensions: '', start: '2025-11-01', end: '2025-11-10', iva: 16, concepts: [], progress: [], expenses: [], notes: []});
const concept = (extra: Partial<Concept> = {}): Concept => ({id: 'c1', code: 'CON-01', description: 'Concreto', unit: 'm³', quantity: 100, price: 100, pricing: 'quoted', indirect: 0, profit: 0, charges: 0, start: '2025-11-01', end: '2025-11-10', ...extra});
const planned = (extra: Partial<Concept> = {}) => { const item = concept(extra); return {...item, daily: distributeDaily(item.quantity, item.start, item.end)}; };
const fixed = () => freezeProject(saveConcept(base(), planned()));
const editor = {author: 'Mariana Solís', reason: 'El cliente lo pidió'};
const near = (actual: number | null, expected: number) => assert.ok(actual !== null && Math.abs(actual - expected) < 0.001, `${actual} ≠ ${expected}`);

test('presupuesto redondea por concepto y calcula el IVA una sola vez', () => {
  const project = {...base(), concepts: [concept({quantity: 3, price: 0.335}), concept({id: 'c2', code: 'B', quantity: 1, price: 10.005})]};
  assert.deepEqual(budgetTotals(project), {subtotal: 11.02, tax: 1.76, total: 12.78});
  assert.deepEqual(budgetTotals({...project, iva: null}), {subtotal: 11.02, tax: null, total: null});
});

test('ejercicio de la reunión: 100 m³ a $100 en diez días', () => {
  let project = fixed();
  assert.equal(project.concepts[0].daily?.length, 10);
  project = recordProgress(project, {conceptId: 'c1', date: '2025-11-03', quantity: 30});
  project = recordProgress(project, {conceptId: 'c1', date: '2025-11-04', quantity: 50});
  project = saveExpense(project, {id: 'g1', conceptId: '', date: '2025-11-04', label: 'Cemento', amount: 6000, iva: 16, quantity: 0, unit: '', category: 'Materiales'});
  const metrics = projectMetrics(project, '2025-11-04');
  assert.deepEqual([metrics.pv, metrics.ev, metrics.ac], [4000, 5000, 6000]);
  near(metrics.spi, 1.25); near(metrics.cpi, 0.8333); near(metrics.eac, 12000);
  assert.equal(metrics.finish, '2025-11-08');
  const early = projectMetrics(project, '2025-11-02');
  assert.deepEqual([early.pv, early.ev, early.ac, early.spi, early.hasProgress], [2000, 0, 0, null, false]);
  assert.match(curveReading(metrics), /adelantada por \$1,000\.00, y se ha gastado más/);
});

test('reparto de cantidades y de dinero cuadra exacto', () => {
  const days = distributeDaily(850, '2025-11-01', '2025-11-11');
  near(days.reduce((sum, day) => sum + day.quantity, 0), 850);
  const amounts = distributeMoney(100, '2025-11-01', '2025-11-03');
  assert.deepEqual(amounts.map(day => day.amount), [33.33, 33.33, 33.34]);
  const item = {...concept({quantity: 3, price: 33.333}), daily: distributeDaily(3, '2025-11-01', '2025-11-03')};
  near(effectiveAmounts(item).reduce((sum, day) => sum + day.amount, 0), conceptTotal(item));
});

test('el término no puede ser antes del inicio, en la obra ni en el concepto', () => {
  assert.throws(() => saveWork(base(), {...base(), start: '2025-11-10', end: '2025-11-01'}), /no puede ser antes/);
  assert.throws(() => saveConcept(base(), concept({start: '2025-11-05', end: '2025-11-02'})), /fin planeado no puede ser antes/);
  assert.throws(() => saveConcept(base(), concept({end: '2025-12-01'})), /dentro del período/);
  assert.throws(() => saveConcept(saveConcept(base(), concept()), concept({id: 'c2', code: 'con-01'})), /ya existe/);
});

test('para fijar el programa hace falta precio y reparto completo', () => {
  assert.throws(() => freezeProject(base()), /al menos un concepto/);
  assert.equal(freezeBlockers({...base(), concepts: [concept({price: 0})]}).length, 2);
  const partial = savePlan(saveConcept(base(), concept()), 'c1', [{date: '2025-11-02', quantity: 40}]);
  assert.throws(() => freezeProject(partial), /Falta repartir/);
  assert.throws(() => savePlan(partial, 'c1', [{date: '2025-11-02', quantity: 101}]), /no puede pasar/);
});

test('editar un programa fijo pide confirmación y deja historial', () => {
  const project = recordProgress(fixed(), {conceptId: 'c1', date: '2025-11-03', quantity: 30});
  assert.throws(() => saveConcept(project, concept({quantity: 120})), /Confirma el cambio/);
  assert.throws(() => saveConcept(project, concept({quantity: 120}), {author: ' ', reason: ''}), /quién hace el cambio/);
  assert.throws(() => saveConcept(project, concept({quantity: 20}), editor), /Ya se ejecutaron 30/);
  const next = saveConcept(project, {...project.concepts[0], quantity: 120}, editor);
  assert.equal(next.changes?.length, 1);
  assert.equal(next.changes![0].detail, 'CON-01: cantidad 100 → 120');
  assert.equal(next.baseline?.subtotal, 12000);
  near(next.concepts[0].daily!.reduce((sum, day) => sum + day.quantity, 0), 120);
  near(next.progress[0].percent, 25);
  assert.equal(next.progress[0].quantity, 30);
  validateProjects({version: 2, projects: [next]});
  assert.equal(project.changes, undefined, 'la obra original no se modifica');
});

test('eliminar en un programa fijo cuenta los avances y protege el último concepto', () => {
  let project = freezeProject(saveConcept(saveConcept(base(), planned()), planned({id: 'c2', code: 'B-02'})));
  project = recordProgress(project, {conceptId: 'c2', date: '2025-11-03', quantity: 10});
  const next = removeConcept(project, 'c2', editor);
  assert.match(next.changes![0].detail, /1 avance registrado/);
  assert.equal(next.progress.length, 0);
  assert.throws(() => removeConcept(next, 'c1', editor), /no puede quedarse sin conceptos/);
});

test('mover el dinero cambia lo programado sin tocar las cantidades', () => {
  const project = fixed(), next = saveAmounts(project, 'c1', [{date: '2025-11-10', amount: 10000}], editor);
  assert.equal(projectMetrics(project, '2025-11-05').pv, 5000);
  assert.equal(projectMetrics(next, '2025-11-05').pv, 0);
  assert.equal(projectMetrics(next, '2025-11-10').pv, 10000);
  assert.throws(() => saveAmounts(project, 'c1', [{date: '2025-11-10', amount: 500}], editor), /debe completar/);
});

test('cambiar las fechas de la obra respeta a sus conceptos', () => {
  assert.throws(() => saveWork(fixed(), {...base(), end: '2025-11-05'}, editor), /CON-01/);
  const next = saveWork(fixed(), {...base(), end: '2025-11-30'}, editor);
  assert.equal(next.changes![0].action, 'Fechas de la obra');
  assert.equal(saveWork(fixed(), {...base(), name: 'Otro nombre'}).changes, undefined);
});

test('el avance es acumulado, sin futuro, retrocesos ni excesos', () => {
  const project = recordProgress(fixed(), {conceptId: 'c1', date: '2025-11-05', quantity: 50});
  assert.throws(() => recordProgress(base(), {conceptId: 'c1', date: '2025-11-05', quantity: 5}), /fija el programa/);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2025-11-06', quantity: 50}), /mayor que 50/);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2025-11-06', quantity: 101}), /lo contratado/);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2999-01-01', quantity: 60}), /futura/);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2025-11-05', quantity: 60}), /esa fecha/);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2025-11-03', quantity: 60}), /no puede ser mayor/);
  assert.equal(projectMetrics(recordProgress(project, {conceptId: 'c1', date: '2025-11-03', quantity: 20}), '2025-11-04').ev, 2000);
});

test('estado de cada concepto al corte', () => {
  let project = fixed();
  const status = (cut: string) => conceptRow(project, project.concepts[0], cut).status;
  assert.equal(status('2025-10-20'), 'pending');
  assert.equal(status('2025-11-03'), 'late');
  project = recordProgress(project, {conceptId: 'c1', date: '2025-11-03', quantity: 30});
  assert.equal(status('2025-11-03'), 'onTime');
  assert.equal(status('2025-11-05'), 'late');
  project = recordProgress(project, {conceptId: 'c1', date: '2025-11-06', quantity: 100});
  assert.equal(status('2025-11-06'), 'done');
  assert.equal(conceptRow(project, project.concepts[0], '2025-11-05').closed, true);
  assert.throws(() => recordProgress(project, {conceptId: 'c1', date: '2025-11-07', quantity: 100}), /100 %/);
});

test('porcentajes no aparentan terminado ni vacío', () => {
  assert.deepEqual([share(99.99, 100), share(0.001, 100), share(100, 100), share(0, 100), share(1, 0)], [99.9, 0.1, 100, 0, 0]);
});

test('flujo clasifica gastos, separa IVA y calcula la utilidad', () => {
  assert.equal(composeCategory(CENTRAL, 'Seguros y fianzas', 'Fianza de anticipo'), 'Central · Seguros y fianzas · Fianza de anticipo');
  assert.throws(() => composeCategory(CENTRAL, 'Seguros y fianzas'), /tipo de seguro/);
  assert.equal(classify('Servicios'), 'Por clasificar');
  const flow = cashFlow(mainExample('2025-12-22'), '2025-12-22');
  assert.deepEqual([flow.collected, flow.paidBase, flow.byGroup['Costo directo']], [319580.58, 260890.75, 244640.75]);
  const result = operatingStatement(flow, 275500.5);
  assert.deepEqual([result.gross, result.overhead, result.operating], [30859.75, 16250, 14609.75]);
  assert.equal(monthlyFlow(mainExample('2025-12-22'), '2025-12-22').at(-1)!.balance, flow.net);
  assert.throws(() => saveIncome(base(), {id: 'i', date: '2025-11-02', label: 'Anticipo', kind: 'income', amount: 0}), /importe positivo/);
});

test('la obra principal coincide con la del escritorio', () => {
  const project = mainExample('2025-12-22'), metrics = projectMetrics(project, '2025-12-22');
  assert.deepEqual([metrics.bac, metrics.ev, metrics.ac], [680283.46, 252407.54, 260890.75]);
  assert.ok(metrics.spi! < 1 && metrics.cpi! < 1);
  assert.equal(workReading(project, metrics).tone, 'late');
  const points = projectSeries(project, '2025-12-22');
  assert.equal(points[0].pv, 0);
  assert.equal(points.at(-1)!.pv, metrics.bac);
  assert.equal(points.at(-1)!.ev, null);
  assert.ok(points.every((point, index) => !index || point.pv >= points[index - 1].pv));
});

test('todas las obras de ejemplo son válidas y variadas', () => {
  for (const ref of ['2025-12-22', '2025-03-01', '2024-02-29']) {
    const works = exampleWorks(ref);
    assert.equal(works.length, 13);
    validateProjects({version: 2, projects: works});
    assert.ok(new Set(works.map(work => workReading(work, projectMetrics(work, ref)).label)).size >= 6);
  }
});

test('acepta respaldos anteriores con precio compuesto, porcentajes y pagos', () => {
  const item = planned({pricing: 'build', indirect: 10, profit: 10, charges: 5});
  const old = {...base(), concepts: [item], baseline: {approvedAt: '2025-11-01T00:00:00Z', subtotal: 12500}, progress: [{id: 'p', conceptId: 'c1', start: '2025-11-01', end: '2025-11-03', percent: 30}],
    expenses: [{id: 'g', conceptId: 'c1', date: '2025-11-03', label: 'Cemento', amount: 10, iva: 16, quantity: 2, unit: 'bulto', category: 'Materiales'}], cash: [{id: 'm', date: '2025-11-03', label: 'Pago', kind: 'payment', amount: 5}], resources: []};
  const [project] = validateProjects(JSON.parse(JSON.stringify({version: 2, projects: [old]}))).projects;
  assert.equal(unitPriceOf(project.concepts[0]), 125);
  assert.equal(projectMetrics(project, '2025-11-04').ev, 3750);
  assert.equal(cashFlow(project, '2025-11-04').collected, 0);
  const draft = {...base(), start: '', end: '', iva: null, concepts: [concept({start: '', end: ''})]};
  validateProjects({version: 2, projects: [draft]});
  assert.equal(saveWork(draft, {...draft, start: '2025-11-01', end: '2025-11-05', iva: 16}).concepts[0].end, '2025-11-05');
});

test('rechaza respaldos ajenos o dañados', () => {
  assert.throws(() => validateProjects({version: 1}), /no es un respaldo/);
  assert.throws(() => validateProjects({version: 2, projects: [{...fixed(), baseline: {approvedAt: '2025-11-01', subtotal: 1}}]}), /no coincide/);
  assert.throws(() => validateProjects({version: 2, projects: [fixed(), fixed()]}), /no válida/);
});

const toBook = async (blob: Blob, name: string): Promise<Book> => ({name, sheets: (await readExcel(blob)).map(sheet => ({name: sheet.sheet, data: sheet.data as unknown[][]}))});

test('la obra exportada a Excel se puede volver a importar completa', async () => {
  const ref = '2025-12-22', project = mainExample(ref);
  const result = readBooks([await toBook(await workWorkbook(project, ref), 'obra.xlsx')]);
  assert.deepEqual([result.name, result.type, result.start, result.end, result.iva], [project.name, project.type, project.start, project.end, 16]);
  assert.deepEqual([result.concepts.length, result.progress.length, result.incomes.length, result.expenses.length], [7, 7, 2, 6]);
  assert.deepEqual(result.concepts.map(item => item.daily), project.concepts.map(item => item.daily));
  assert.ok(result.concepts.every(item => !item.amounts));
  const {project: copy, skipped} = createFromImport(result, {name: result.name, type: result.type, dimensions: result.scope, start: project.start, end: project.end, iva: 16}, {concepts: new Set(result.concepts.map(item => item.id)), progress: true, incomes: true, expenses: true});
  assert.deepEqual(skipped, []);
  const before = projectMetrics(project, ref), after = projectMetrics(copy, ref);
  assert.deepEqual([after.bac, after.ev, after.ac, after.pv], [before.bac, before.ev, before.ac, before.pv]);
  assert.deepEqual(cashFlow(copy, ref).byGroup, cashFlow(project, ref).byGroup);
  validateProjects({version: 2, projects: [copy]});
  assert.ok((await budgetWorkbook(project)).size > 2000);
});

test('cuatro libros separados arman una obra', () => {
  const ref = '2025-12-22', books = exampleBooks(ref).map(book => ({name: book.name, sheets: book.sheets})), result = readBooks(books);
  assert.equal(result.name, 'Unidad deportiva El Encino');
  assert.deepEqual(result.files.map(file => file.found), ['Conceptos', 'Avance real', 'Cobros · Gastos', 'Curva S (solo para comparar)']);
  assert.ok(result.concepts.length === 5 && result.progress.length > 5 && result.expenses.length > 2 && result.incomes.length > 1);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(readBooks([...books].reverse()).concepts.map(item => item.code), result.concepts.map(item => item.code));
});

test('un catálogo cualquiera se lee aunque venga desordenado', () => {
  const result = readBooks([{name: 'Catálogo cliente.xlsx', sheets: [{name: 'Hoja1', data: [
    ['CONSTRUCTORA DE PRUEBA'], [], ['No.', 'DESCRIPCIÓN DEL CONCEPTO', 'U.', 'CANT.', 'P.U.', 'IMPORTE'],
    ['1.1', 'Limpieza   del terreno', 'm2', '1,200.50', '$ 10.00', null], ['PRELIMINARES', null, null, null, null, null],
    ['1.2', 'Excavación', 'm3', 10, null, 2500], ['1.2', 'Relleno', 'm3', 5, 80, 400], [null, 'SUBTOTAL', null, null, null, 14905]]}]}]);
  assert.deepEqual(result.concepts.map(item => [item.code, item.quantity, item.price]), [['1.1', 1200.5, 10], ['1.2', 10, 250], ['1.2-2', 5, 80]]);
  assert.match(result.warnings[0], /1 clave repetida/);
  const outcome = applyImport(saveConcept(base(), concept({code: '1.1'})), result, {concepts: new Set(result.concepts.map(item => item.id)), progress: false, incomes: false, expenses: false});
  assert.equal(outcome.added.concepts, 2);
  assert.match(outcome.skipped[0], /ya existe/);
});

test('importar a un programa fijo pide confirmación y deja un solo cambio', () => {
  const result = readBooks([{name: 'Extra.xlsx', sheets: [{name: 'Hoja1', data: [
    ['Clave', 'Concepto', 'Unidad', 'Cantidad', 'Precio'], ['EX-1', 'Relleno', 'm³', 5, 80], ['EX-2', 'Acarreo', 'm³', 10, 20]]}]}]);
  const selection = {concepts: new Set(result.concepts.map(item => item.id)), progress: false, incomes: false, expenses: false}, project = fixed();
  assert.equal(applyImport(project, result, selection).added.concepts, 0, 'sin confirmar no entra nada');
  const {project: next, added} = applyImport(project, result, selection, editor);
  assert.equal(added.concepts, 2);
  assert.deepEqual(next.changes!.map(change => [change.action, change.author]), [['Conceptos importados', 'Mariana Solís']]);
  assert.match(next.changes![0].detail, /^2 conceptos desde Excel por \$600\.00$/);
  assert.equal(next.baseline?.subtotal, 10600);
  validateProjects({version: 2, projects: [next]});
});

test('programa por columnas de fecha', () => {
  const date = (day: string) => new Date(`${day}T00:00:00Z`);
  const [item] = readBooks([{name: 'p.xlsx', sheets: [{name: 'P', data: [['Clave', 'Concepto', 'Unidad', 'Cantidad', 'Precio', date('2025-11-01'), date('2025-11-02'), date('2025-11-03')], ['A', 'Muro', 'm²', 10, 5, null, 4, 6]]}]}]).concepts;
  assert.deepEqual([item.start, item.end, item.daily?.length], ['2025-11-02', '2025-11-03', 2]);
});

test('el .zip lleva todas las obras y detecta las que ya están', async () => {
  const works = exampleWorks('2025-12-22').slice(0, 4), bytes = await writePackage(works, budgetWorkbook), incoming = readPackage(bytes);
  assert.deepEqual(incoming, JSON.parse(JSON.stringify(works)));
  const current = [works[0], {...works[1], name: 'Con otro nombre'}, {...works[2], notes: ['Otra nota']}];
  assert.deepEqual(comparePackage(incoming, current, id => id === works[2].id).map(item => item.state), ['same', 'different', 'cloud', 'new']);
  const merged = mergePackage(current, [incoming[1], incoming[3]]);
  assert.deepEqual(merged.map(work => work.name), [works[0].name, works[1].name, works[2].name, works[3].name]);
  assert.throws(() => readPackage(new Uint8Array([1, 2, 3])), /dañado/);
  await assert.rejects(writePackage([], budgetWorkbook), /Todavía no tienes obras/);
});

test('fechas y búsqueda', () => {
  assert.equal(parseDay('5/3/2025'), '2025-03-05');
  assert.equal(parseDay('31/02/2025'), null);
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(duration('2025-11-01', '2025-11-10'), 10);
  assert.ok(matches('Excavación en zanja', 'zanja excavacion') && !matches('Excavación', 'muro'));
});
