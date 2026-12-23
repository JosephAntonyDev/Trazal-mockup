import {addDays, today} from './dates.ts';
import {budgetTotals, conceptTotal, distributeDaily, freezeProject, newId, progressOf, quantityOf, roundMoney, valueAt} from './project.ts';
import type {CashEntry, Concept, Day, Expense, Progress, Project} from './types.ts';

// Todas las obras, personas e importes de este archivo son inventados.
type Line = [code: string, description: string, unit: string, quantity: number, price: number, from: number, to: number];

const concept = ([code, description, unit, quantity, price]: Line, start: Day, end: Day): Concept => ({
  id: newId(), code, description, unit, quantity, price, pricing: 'quoted', indirect: 0, profit: 0, charges: 0, start, end, daily: distributeDaily(quantity, start, end),
});
const measured = (target: Concept, date: Day, quantity: number, note = ''): Progress => ({id: newId(), conceptId: target.id, start: date, end: date, quantity, percent: Math.min(100, quantity / target.quantity * 100), ...(note ? {note} : {})});
const expense = (date: Day, category: string, label: string, amount: number, iva = 16): Expense => ({id: newId(), conceptId: '', date, category, label, amount, iva, quantity: 0, unit: ''});
const income = (date: Day, category: string, label: string, amount: number): CashEntry => ({id: newId(), date, kind: 'income', category, label, amount, iva: 16});

/** Obra principal del recorrido: tiene de todo, incluido un cambio en el historial. */
/** El programa de una obra de ejemplo se fijó antes de empezarla, no hoy. */
const fixBefore = (project: Project, ref: Day): Project => {
  const fixed = freezeProject(project), day = addDays(project.start, -4);
  return {...fixed, baseline: {...fixed.baseline!, approvedAt: `${day < ref ? day : ref}T16:00:00.000Z`}};
};

export function mainExample(ref: Day = today()): Project {
  const start = addDays(ref, -60), end = addDays(ref, 30), at = (offset: number) => addDays(start, offset);
  const lines: Line[] = [
    ['PRE-001', 'Trazo y nivelación del terreno', 'm²', 850, 14.5, 0, 10],
    ['PRE-002', 'Despalme con equipo mecánico, espesor de 20 cm', 'm³', 170, 92.75, 5, 15],
    ['CIM-001', 'Excavación a mano en zapatas, incluye afine de taludes', 'm³', 64.35, 318.4, 12, 25],
    ['CIM-002', "Concreto f'c = 250 kg/cm² en cimentación", 'm³', 48.2, 2985.6, 20, 40],
    ['PIS-001', 'Piso de concreto de 10 cm con malla electrosoldada', 'm²', 640, 468.9, 35, 65],
    ['AND-001', 'Andador de adocreto de 8 cm sobre cama de arena', 'm²', 310, 385, 55, 80],
    ['ILU-001', 'Luminaria solar de 60 W en poste de 6 m', 'pieza', 10, 6835, 70, 90],
  ];
  const concepts = lines.map(line => concept(line, at(line[5]), at(line[6])));
  const [survey, strip, dig, footing, floor] = concepts;
  const fixed = fixBefore({
    id: newId(), name: 'Parque Las Jacarandas, etapa 1', type: 'Otra obra civil', dimensions: 'Cancha de usos múltiples, andadores y alumbrado', start, end, iva: 16, example: true, concepts,
    notes: ['Confirmar con el proveedor la entrega del adocreto antes de iniciar los andadores.'], progress: [], expenses: [],
    reminder: {date: end, text: 'Entrega de la obra. Después de esta fecha pueden aplicar penas convencionales.'},
    resources: [
      {id: newId(), name: 'Concreto premezclado', kind: 'Material', unit: 'm³', quantity: 48, price: 2150, notes: "f'c = 250 kg/cm²", imageId: 'concreto'},
      {id: newId(), name: 'Varilla corrugada de 3/8', kind: 'Material', unit: 'kg', quantity: 1200, price: 24, notes: '', imageId: 'varillas'},
      {id: newId(), name: 'Arena para cama de adocreto', kind: 'Material', unit: 'm³', quantity: 16, price: null, notes: 'Precio por confirmar', imageId: 'arena'},
      {id: newId(), name: 'Excavación en zapatas', kind: 'Servicio / trabajo', unit: 'm³', quantity: 64, price: 180, notes: 'Cuadrilla contratada', imageId: 'excavacion'},
    ],
    cash: [income(at(2), 'Anticipo', 'Anticipo del 30 %', 180000), income(at(32), 'Estimación cobrada', 'Estimación 1', 95500.5)],
  }, ref);
  return {
    ...fixed,
    changes: [{id: newId(), at: new Date(Date.parse(at(34)) + 16.4 * 3_600_000).toISOString(), author: 'Mariana Solís', action: 'Concepto editado', detail: 'PIS-001: cantidad 620 → 640', reason: 'El cliente autorizó más superficie'}],
    progress: [
      measured(survey, at(5), 400, 'Medido con cinta'), measured(survey, at(11), 850),
      measured(strip, at(16), 170), measured(dig, at(27), 64.35, 'Se entregó a topografía'),
      measured(footing, at(32), 22, 'Zapatas del eje A'), measured(footing, at(45), 40),
      measured(floor, at(56), 180, 'Falta la malla del lado norte'),
    ],
    expenses: [
      expense(at(3), 'Maquinaria', 'Renta de motoconformadora', 21500),
      expense(at(20), 'Materiales', 'Cemento, grava y arena', 88340.75),
      expense(at(25), 'Mano de obra', 'Cuadrilla de albañilería', 36800, 0),
      expense(at(38), 'Central · Gastos de oficina', 'Papelería y licencias', 3450),
      expense(at(40), 'Campo · Honorarios, sueldos y prestaciones', 'Vigilancia de la obra', 12800, 0),
      expense(at(56), 'Materiales', 'Concreto premezclado y malla', 98000),
    ],
  };
}

const TEMPLATES: Record<string, Line[]> = {
  'Caminos y carreteras': [
    ['TER-01', 'Desmonte y despalme del derecho de vía', 'm²', 5200, 11.8, 0, .18], ['TER-02', 'Corte y formación de terracerías', 'm³', 1450, 86.4, .1, .4],
    ['PAV-01', 'Base hidráulica compactada al 95 %', 'm³', 620, 412, .32, .6], ['PAV-02', 'Carpeta asfáltica de 5 cm', 'm²', 4100, 189.5, .55, .85],
    ['DRE-01', 'Cuneta de concreto simple', 'm', 780, 264, .5, .88], ['SEN-01', 'Señalamiento horizontal y vertical', 'lote', 1, 86400, .88, 1],
  ],
  'Agua potable y drenaje': [
    ['PRE-01', 'Trazo y nivelación para línea de conducción', 'm', 960, 18.2, 0, .12], ['EXC-01', 'Excavación en zanja con retroexcavadora', 'm³', 690, 148.6, .06, .5],
    ['TUB-01', 'Tubería de PVC hidráulico de 4 pulgadas', 'm', 960, 312.4, .2, .7], ['VAL-01', 'Caja de válvulas con tapa de hierro', 'pieza', 6, 14850, .45, .8],
    ['TOM-01', 'Toma domiciliaria completa', 'pieza', 84, 1680, .6, .95], ['REL-01', 'Relleno y compactación de zanja', 'm³', 540, 96.3, .5, 1],
  ],
  Escuelas: [
    ['DEM-01', 'Retiro de aplanado en mal estado', 'm²', 420, 48.5, 0, .15], ['IMP-01', 'Impermeabilización de azotea', 'm²', 680, 215, .1, .45],
    ['ALB-01', 'Muro de block de 15 cm', 'm²', 240, 498.6, .2, .6], ['CAN-01', 'Ventana de aluminio de 1.50 × 1.20 m', 'pieza', 18, 3920, .5, .85],
    ['PIN-01', 'Pintura vinílica en muros y plafones', 'm²', 1350, 74.8, .7, 1],
  ],
  Electrificación: [
    ['POS-01', 'Poste de concreto de 12 m, hincado', 'pieza', 22, 11850, 0, .4], ['CAB-01', 'Cable ACSR 1/0 tendido y tensado', 'm', 2600, 68.4, .3, .75],
    ['TRA-01', 'Transformador de 45 kVA instalado', 'pieza', 3, 96400, .5, .85], ['LUM-01', 'Luminaria LED de 100 W', 'pieza', 40, 4280, .65, 1],
  ],
  Edificación: [
    ['CIM-01', 'Zapata aislada de concreto armado', 'm³', 58, 4120, 0, .25], ['EST-01', 'Estructura de acero para cubierta', 'kg', 9600, 52.8, .2, .6],
    ['CUB-01', 'Cubierta de lámina con aislante', 'm²', 720, 486, .5, .8], ['PIS-01', 'Firme de concreto pulido de 15 cm', 'm²', 700, 538, .6, .92],
    ['INS-01', 'Instalación eléctrica y de iluminación', 'lote', 1, 214000, .55, 1],
  ],
  'Otra obra civil': [
    ['PRE-01', 'Limpieza y trazo del terreno', 'm²', 980, 16.4, 0, .15], ['BAN-01', 'Banqueta de concreto de 10 cm', 'm²', 620, 412.6, .12, .6],
    ['GUA-01', 'Guarnición de concreto de 15 × 40 cm', 'm', 540, 286, .2, .7], ['RAM-01', 'Rampa con acabado antiderrapante', 'pieza', 14, 5380, .55, .9],
    ['JAR-01', 'Suministro y plantación de árboles', 'pieza', 46, 890, .8, 1],
  ],
};

/** `pace` es el avance frente a lo programado; sin él, la obra queda en borrador. */
type Spec = {name: string; type: string; scope: string; from: number; to: number; pace?: number; cost?: number; scale?: number; open?: boolean};
const WORKS: Spec[] = [
  {name: 'Camino Los Sauces', type: 'Caminos y carreteras', scope: '1.4 km de pavimento y cunetas', from: -75, to: 45, pace: 1.06, cost: .82},
  {name: 'Red de agua potable, col. El Mirador', type: 'Agua potable y drenaje', scope: '960 m de línea y 84 tomas', from: -40, to: 65, pace: .99995, cost: .88},
  {name: 'Bodega El Fresno', type: 'Edificación', scope: 'Nave de 720 m² con oficinas', from: -90, to: 25, pace: .78, cost: 1.08},
  {name: 'Barda perimetral, escuela primaria', type: 'Escuelas', scope: 'Muro, ventanas y pintura', from: -120, to: -18, pace: 9, cost: .86},
  {name: 'Alumbrado de la avenida Los Pinos', type: 'Electrificación', scope: '40 luminarias y 22 postes', from: -30, to: 50, pace: .7, cost: .95},
  {name: 'Banquetas del centro, primera etapa', type: 'Otra obra civil', scope: '620 m² con rampas accesibles', from: 12, to: 82, pace: 0},
  {name: 'Techumbre de cancha, secundaria', type: 'Escuelas', scope: 'Cubierta e iluminación', from: 5, to: 70, scale: 1.4},
  {name: 'Puente vehicular Arroyo Seco', type: 'Caminos y carreteras', scope: 'Accesos y losa de 18 m', from: 20, to: 170, scale: 2.1},
  {name: 'Drenaje sanitario, barrio La Loma', type: 'Agua potable y drenaje', scope: '1.2 km de colector', from: -110, to: 10, pace: .93, cost: .97, scale: 1.3},
  {name: 'Clínica rural San Mateo', type: 'Edificación', scope: 'Consultorios y sala de espera', from: -15, to: 105, pace: 1.12, cost: .9, scale: .7},
  {name: 'Electrificación del ejido Las Palmas', type: 'Electrificación', scope: '2.6 km de red y 3 transformadores', from: -150, to: -40, pace: 9, cost: 1.03},
  {name: 'Plaza de los Oficios', type: 'Otra obra civil', scope: '', from: 30, to: 110, open: true},
];

function build(spec: Spec, ref: Day): Project {
  const start = addDays(ref, spec.from), end = addDays(ref, spec.to), length = spec.to - spec.from, scale = spec.scale ?? 1;
  const concepts = TEMPLATES[spec.type].map(line => {
    const size = line[2] === 'lote' ? 1 : Math.max(1, Math.round(line[3] * scale));
    const made = concept([line[0], line[1], line[2], size, line[4], 0, 0], addDays(start, Math.round(line[5] * length)), addDays(start, Math.round(line[6] * length)));
    return spec.open ? {...made, daily: undefined} : made;
  });
  const draft: Project = {id: newId(), name: spec.name, type: spec.type, dimensions: spec.scope, start, end, iva: spec.open ? null : 16, example: true, concepts, notes: [], progress: [], expenses: [], cash: []};
  if (spec.pace === undefined) return draft;
  const project = fixBefore(draft, ref), pace = spec.pace, cost = spec.cost ?? 1, last = ref;
  if (!pace) return project;
  for (const item of concepts) {
    let done = 0;
    for (let step = 1; step <= 6; step++) {
      const date = addDays(item.start, Math.round((spec.to < 0 ? Date.parse(item.end) - Date.parse(item.start) : Date.parse(ref) - Date.parse(item.start)) / 86_400_000 * step / 6));
      if (date > last || date < item.start) continue;
      const planned = item.daily!.filter(day => day.date <= date).reduce((total, day) => total + day.quantity, 0);
      const next = Math.min(item.quantity, Math.round(planned * pace * 100) / 100);
      if (next <= done || project.progress.some(entry => entry.conceptId === item.id && entry.end === date)) continue;
      project.progress.push(measured(item, date, next));
      done = next;
    }
  }
  const bills: [string, string, number][] = [['Materiales', 'Materiales de la quincena', .56], ['Mano de obra', 'Cuadrillas en sitio', .24], ['Maquinaria', 'Renta de equipo', .12], ['Campo · Honorarios, sueldos y prestaciones', 'Residente y vigilancia', .05], ['Central · Gastos de oficina', 'Administración', .03]];
  const dates = [...new Set(project.progress.map(entry => entry.end))].sort(), groups = Math.min(6, dates.length);
  let paid = 0, billed = 0;
  for (let index = 0; index < groups; index++) {
    const date = dates[Math.floor((index + 1) * dates.length / groups) - 1];
    const earned = concepts.reduce((total, item) => { const entry = progressOf(project, item.id).filter(value => value.end <= date).at(-1); return total + (entry ? valueAt(item, quantityOf(item, entry)) : 0); }, 0);
    const [category, label, weight] = bills[index % bills.length], due = roundMoney((earned - paid) * cost);
    if (due > 0) project.expenses.push(expense(date, category, label, roundMoney(due * (1 - weight / 4))), expense(date, bills[(index + 1) % bills.length][0], bills[(index + 1) % bills.length][1], roundMoney(due * weight / 4)));
    if (index % 2 && earned > billed) { project.cash!.push(income(date, 'Estimación cobrada', `Estimación ${(index + 1) / 2}`, roundMoney((earned - billed) * .7))); billed = earned; }
    paid = earned;
  }
  project.cash!.unshift(income(addDays(start, 1) > last ? last : addDays(start, 1), 'Anticipo', 'Anticipo del 30 %', roundMoney(budgetTotals(project).subtotal * .3)));
  return project;
}

export const exampleWorks = (ref: Day = today()): Project[] => [mainExample(ref), ...WORKS.map(spec => build(spec, ref))];

/** Cuatro libros ficticios para probar la importación sin tener un Excel a la mano. */
export function exampleBooks(ref: Day = today()): {name: string; sheets: {name: string; data: unknown[][]}[]}[] {
  const work = build({name: 'Unidad deportiva El Encino', type: 'Otra obra civil', scope: 'Banquetas, rampas y áreas verdes', from: -45, to: 40, pace: .9, cost: .9}, ref);
  const asDate = (day: Day) => new Date(`${day}T00:00:00Z`);
  const codeOf = (id: string) => work.concepts.find(item => item.id === id)!.code;
  return [
    {name: 'Catálogo y programa.xlsx', sheets: [{name: 'Catálogo', data: [['Obra:', work.name], ['Tipo:', work.type], ['Alcance:', work.dimensions], ['Inicio:', asDate(work.start)], ['Término:', asDate(work.end)], ['IVA %:', 16], [],
      ['Clave', 'Concepto', 'Unidad', 'Cantidad', 'P. unitario', 'Importe', 'Inicio', 'Término'],
      ...work.concepts.map(item => [item.code, item.description, item.unit, item.quantity, item.price, conceptTotal(item), asDate(item.start), asDate(item.end)])]}]},
    {name: 'Avance real.xlsx', sheets: [{name: 'Avance', data: [['Fecha', 'Clave', 'Acumulado', 'Observación'], ...work.progress.map(entry => [asDate(entry.end), codeOf(entry.conceptId), entry.quantity, ''])]}]},
    {name: 'Flujo de efectivo.xlsx', sheets: [
      {name: 'Cobros', data: [['Fecha', 'Categoría', 'Descripción', 'Importe', 'IVA %'], ...work.cash!.map(entry => [asDate(entry.date), entry.category, entry.label, entry.amount, entry.iva])]},
      {name: 'Gastos', data: [['Fecha', 'Rubro', 'Descripción', 'Importe', 'IVA %'], ...work.expenses.map(entry => [asDate(entry.date), entry.category, entry.label, entry.amount, entry.iva])]}]},
    {name: 'Curva S.xlsx', sheets: [{name: 'Curva', data: [['Fecha', 'Programado', 'Ejecutado', 'Gastado'], [asDate(work.end), budgetTotals(work).subtotal, '', '']]}]},
  ];
}
