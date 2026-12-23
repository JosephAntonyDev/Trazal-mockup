import {useState} from 'react';
import {Trash2} from 'lucide-react';
import {addDays, clampDay, daysBetween, duration, isDay, today} from '../core/dates.ts';
import {BOND_TYPES, baseRubricOf, bondTypeOf, BONDS, classify, composeCategory, GROUPS, INCOME_CATEGORIES, incomeCategory, rubricsFor, totalOf, UNCLASSIFIED} from '../core/flow.ts';
import {dayText, money, percent, plural, quantity as quantityText, share} from '../core/format.ts';
import {conceptRow, conceptTotal, executedQuantity, newId, progressOf, quantityOf, recordProgress, removeConcept, saveConcept, saveExpense, saveIncome, saveWork, unitPriceOf, valueAt, WORK_TYPES, type WorkFields} from '../core/project.ts';
import type {CashEntry, Concept, Day, Expense, Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {Button, DateField, Dialog, Field, FormError, Help, NumberInput, PlanBar, toNumber, useErrorText} from '../ui/kit.tsx';

const editable = (value: number) => String(value);

/** Si el inicio pasa al término, el término se recorre conservando la duración. */
function usePeriod(start: Day | '', end: Day | '', limit?: Day) {
  const {toast} = useStore(), [period, setPeriod] = useState({start, end});
  return {
    ...period,
    setEnd: (value: Day) => setPeriod({...period, end: value}),
    setStart: (value: Day) => {
      if (!isDay(period.end) || value <= period.end) { setPeriod({...period, start: value}); return; }
      const moved = addDays(value, isDay(period.start) ? daysBetween(period.start, period.end) : 0), next = limit && moved > limit ? limit : moved;
      setPeriod({start: value, end: next});
      toast(`El término se recorrió al ${dayText(next)} para no quedar antes del inicio. Puedes cambiarlo.`, 'warn');
    },
  };
}

export function WorkDialog({project, onClose, onSaved}: {project?: Project; onClose(): void; onSaved?(project: Project): void}) {
  const {guard, update, toast} = useStore(), {error, attempt} = useErrorText();
  const [name, setName] = useState(project?.name ?? ''), [type, setType] = useState(project?.type ?? ''), [scope, setScope] = useState(project?.dimensions ?? '');
  const [iva, setIva] = useState(project ? project.iva === null ? '' : editable(project.iva) : '16');
  const period = usePeriod(project?.start || today(), project?.end || addDays(today(), 89));
  const save = () => attempt(() => {
    const fields: WorkFields = {name, type, dimensions: scope, start: period.start as Day, end: period.end as Day, iva: iva.trim() === '' ? null : toNumber(iva)};
    if (!project) {
      const next = saveWork({id: newId(), ...fields, concepts: [], progress: [], expenses: [], notes: [], cash: []}, fields);
      update(next); toast('Obra creada. Agrega sus conceptos para formar el presupuesto.'); onClose(); onSaved?.(next);
      return;
    }
    const finish = (next: Project) => { toast('Obra actualizada.'); onSaved?.(next); };
    if (project.baseline && (project.start !== fields.start || project.end !== fields.end)) {
      saveWork(project, fields, {author: 'Comprobación', reason: ''});
      guard(project, 'Cambiar las fechas de la obra.', edit => saveWork(project, fields, edit), finish);
    } else { const next = saveWork(project, fields); update(next); finish(next); }
    onClose();
  });
  return <Dialog title={project ? 'Editar obra' : 'Crear obra'} onClose={onClose}><form onSubmit={event => { event.preventDefault(); save(); }}>
    <div className="form-grid">
      <Field wide label="Título de la obra" required><input autoFocus={!project} value={name} maxLength={180} onChange={event => setName(event.target.value)} placeholder="Ej. Pavimentación de la calle Hidalgo"/></Field>
      <Field label="Tipo de obra" required><select value={type} onChange={event => setType(event.target.value)}><option value="" disabled>Selecciona un tipo</option>{[...new Set([...WORK_TYPES, ...(project ? [project.type] : [])])].map(item => <option key={item}>{item}</option>)}</select></Field>
      <Field label="IVA de la obra" hint="Vacío: IVA por definir." help={<Help title="IVA de la obra">Si aún no defines la tasa, déjalo vacío. Escribe 0 si la obra está exenta.</Help>}><NumberInput value={iva} onChange={setIva} suffix="%"/></Field>
      <DateField label="Inicio de la obra" required value={period.start} onChange={period.setStart}/>
      <DateField label="Término de la obra" required value={period.end} onChange={period.setEnd} min={period.start || undefined} reason="El término no puede ser antes que el inicio." hint={isDay(period.start) && isDay(period.end) ? plural(duration(period.start, period.end), 'día', 'días') : undefined}/>
      <Field wide label="Dimensiones o alcance"><textarea rows={2} value={scope} maxLength={240} onChange={event => setScope(event.target.value)} placeholder="Ej. 450 m² de concreto hidráulico y guarniciones"/></Field>
    </div><FormError>{error}</FormError>
    <footer className="dialog-actions"><Button onClick={onClose}>Cancelar</Button><Button tone="primary" type="submit" disabled={!name.trim() || !type}>{project ? 'Guardar cambios' : 'Crear obra'}</Button></footer></form></Dialog>;
}

export function ConceptDialog({project, concept, onClose}: {project: Project; concept?: Concept; onClose(): void}) {
  const {guard, toast} = useStore(), {error, attempt} = useErrorText(), [removing, setRemoving] = useState(false);
  const [code, setCode] = useState(concept?.code ?? ''), [description, setDescription] = useState(concept?.description ?? ''), [unit, setUnit] = useState(concept?.unit ?? '');
  const [amount, setAmount] = useState(concept ? editable(concept.quantity) : ''), [price, setPrice] = useState(concept ? editable(unitPriceOf(concept)) : '');
  const period = usePeriod(concept?.start || project.start, concept?.end || project.end, project.end);
  const samePrice = concept && toNumber(price) === unitPriceOf(concept);
  const draft: Concept = {...(concept ?? {id: newId(), pricing: 'quoted', indirect: 0, profit: 0, charges: 0}), ...(samePrice ? {pricing: concept.pricing, price: concept.price} : {pricing: 'quoted', price: price.trim() === '' ? 0 : toNumber(price), indirect: 0, profit: 0, charges: 0}),
    code, description, unit, quantity: toNumber(amount), start: period.start, end: period.end} as Concept;
  const total = Number.isFinite(draft.quantity * draft.price) ? conceptTotal(draft) : 0, measured = concept ? progressOf(project, concept.id).length : 0;
  const run = (summary: string, apply: (edit?: {author: string; reason: string}) => Project, done: string) => attempt(() => {
    // Se comprueba antes de pedir la confirmación, para corregir aquí mismo.
    apply(project.baseline ? {author: 'Comprobación', reason: ''} : undefined);
    onClose();
    guard(project, summary, apply, () => toast(done));
  });
  if (removing && concept) return <Dialog title={`¿Eliminar ${concept.code}?`} onClose={() => setRemoving(false)}><p>{concept.description}, por {money(conceptTotal(concept))}.</p>{measured > 0 && <p>También se eliminarán {plural(measured, 'avance registrado', 'avances registrados')}.</p>}<FormError>{error}</FormError>
    <footer className="dialog-actions"><Button onClick={() => setRemoving(false)}>Cancelar</Button><Button tone="danger" icon={Trash2} onClick={() => run(`Eliminar ${concept.code}.`, edit => removeConcept(project, concept.id, edit), 'Concepto eliminado.')}>Eliminar concepto</Button></footer></Dialog>;
  return <Dialog title={concept ? 'Editar concepto' : 'Agregar concepto'} onClose={onClose}><form onSubmit={event => { event.preventDefault(); run(concept ? `Editar ${concept.code}.` : `Agregar ${code}.`, edit => saveConcept(project, draft, edit), concept ? 'Concepto guardado.' : 'Concepto agregado al presupuesto.'); }}>
    <div className="form-grid">
      <Field label="Clave" required><input autoFocus={!concept} value={code} maxLength={60} onChange={event => setCode(event.target.value)} placeholder="Ej. PRE-001"/></Field>
      <Field label="Unidad" required><input value={unit} maxLength={30} list="unidades" onChange={event => setUnit(event.target.value)} placeholder="Ej. m²"/><datalist id="unidades">{['m', 'm²', 'm³', 'kg', 'pieza', 'lote', 'tonelada', 'jornal'].map(item => <option key={item} value={item}/>)}</datalist></Field>
      <Field wide label="Descripción" required><textarea rows={2} value={description} maxLength={1000} onChange={event => setDescription(event.target.value)} placeholder="Ej. Excavación a mano en zapatas"/></Field>
      <Field label="Cantidad" required><NumberInput value={amount} onChange={setAmount}/></Field>
      <Field label="Precio unitario sin IVA" hint={project.baseline ? undefined : 'Puede quedar pendiente hasta fijar el programa.'}><NumberInput value={price} onChange={setPrice}/></Field>
      <DateField label="Inicio planeado" required value={period.start} onChange={period.setStart} min={project.start} max={project.end} reason="Debe quedar dentro del período de la obra; puedes ampliarlo en «Editar obra»."/>
      <DateField label="Fin planeado" required value={period.end} onChange={period.setEnd} min={period.start || project.start} max={project.end} reason="No puede ser antes del inicio planeado ni después del término de la obra."/>
    </div>
    <p className="form-total"><span>Importe sin IVA</span><strong>{money(total)}</strong></p><FormError>{error}</FormError>
    <footer className="dialog-actions">{concept && <Button tone="quiet" icon={Trash2} onClick={() => setRemoving(true)} className="first">Eliminar</Button>}<Button onClick={onClose}>Cancelar</Button><Button tone="primary" type="submit" disabled={!code.trim() || !description.trim() || !unit.trim() || !(draft.quantity > 0)}>{concept ? 'Guardar cambios' : 'Agregar concepto'}</Button></footer></form></Dialog>;
}

export function ProgressDialog({project, conceptId, onClose}: {project: Project; conceptId?: string; onClose(): void}) {
  const {cut, update, toast} = useStore(), {error, attempt} = useErrorText();
  const open = project.concepts.filter(concept => !conceptRow(project, concept, '9999-12-31').closed);
  const [selected, setSelected] = useState(conceptId ?? open[0]?.id ?? ''), [date, setDate] = useState<Day>(clampDay(cut, project.start, today())), [mode, setMode] = useState<'quantity' | 'percent'>('quantity'), [value, setValue] = useState(''), [note, setNote] = useState('');
  const concept = project.concepts.find(item => item.id === selected);
  if (!concept) return <Dialog title="Capturar avance" onClose={onClose}><p>Todos los conceptos ya llegaron al 100 %.</p></Dialog>;
  const before = executedQuantity(project, concept, date), row = conceptRow(project, concept, date), typed = toNumber(value);
  const total = mode === 'quantity' ? typed : Math.round(concept.quantity * typed * 100) / 10_000, ready = Number.isFinite(total) && total > 0;
  const planned = share(row.plannedAmount || row.planned, conceptTotal(concept) || concept.quantity), next = ready ? share(total, concept.quantity) : share(before, concept.quantity), last = progressOf(project, concept.id).at(-1);
  return <Dialog title="Capturar avance" onClose={onClose} help={<Help title="Avance acumulado">Escribe todo lo ejecutado desde el inicio, no solo lo de hoy. Si ayer llevabas 40 m² y hoy hiciste 10, escribe 50.</Help>}>
    <form onSubmit={event => { event.preventDefault(); attempt(() => { update(recordProgress(project, {conceptId: concept.id, date, quantity: total, note})); toast(`${concept.code} quedó en ${percent(next)}.`); onClose(); }); }}>
      <Field label="Concepto" required><select value={selected} onChange={event => { setSelected(event.target.value); setValue(''); }}>{open.map(item => <option key={item.id} value={item.id}>{item.code} · {item.description}</option>)}</select></Field>
      <div className="form-grid" style={{marginTop: 18}}><DateField label="Fecha de la medición" required value={date} onChange={setDate} min={project.start} max={today()} reason="El avance no puede tener una fecha futura ni anterior a la obra."/>
        <Field label="Total ejecutado" required hint={last ? `Último registro: ${quantityText(quantityOf(concept, last))} ${concept.unit}, el ${dayText(last.end)}.` : `Contratado: ${quantityText(concept.quantity)} ${concept.unit}.`}><NumberInput autoFocus value={value} onChange={setValue} suffix={mode === 'quantity' ? concept.unit : '%'}/></Field></div>
      <div className="segmented" role="group" aria-label="Capturar por"><button type="button" aria-pressed={mode === 'quantity'} onClick={() => { setMode('quantity'); setValue(''); }}>Por cantidad</button><button type="button" aria-pressed={mode === 'percent'} onClick={() => { setMode('percent'); setValue(''); }}>Por porcentaje</button></div>
      <section className="preview" aria-live="polite"><p><strong>{ready ? `Quedará en ${percent(next)}` : `Hoy va en ${percent(next)}`}</strong><span>El programa marca {percent(planned)} ese día</span></p><PlanBar executed={next} planned={planned} label={`Ejecutado ${percent(next)}, programado ${percent(planned)}`}/>{ready && total > before && <p><span>Suma {quantityText(Math.round((total - before) * 10_000) / 10_000)} {concept.unit}</span><span>{money(valueAt(concept, Math.min(total, concept.quantity)) - valueAt(concept, before))}</span></p>}</section>
      <Field label="Observación"><input value={note} maxLength={300} onChange={event => setNote(event.target.value)} placeholder="Ej. Falta el tramo del lado norte"/></Field>
      <FormError>{error}</FormError><footer className="dialog-actions"><Button onClick={onClose}>Cancelar</Button><Button tone="primary" type="submit" disabled={!ready}>Guardar avance</Button></footer></form></Dialog>;
}

export type ExpenseDraft = Partial<Pick<Expense, 'label' | 'amount' | 'quantity' | 'unit' | 'category'>>;
export function ExpenseDialog({project, expense, draft, onClose}: {project: Project; expense?: Expense; draft?: ExpenseDraft; onClose(): void}) {
  const {cut, update, toast} = useStore(), {error, attempt} = useErrorText(), source = expense?.category ?? draft?.category ?? '';
  const [group, setGroup] = useState(source ? classify(source) : GROUPS[0]), [rubric, setRubric] = useState(baseRubricOf(source)), [bond, setBond] = useState(bondTypeOf(source));
  const [label, setLabel] = useState(expense?.label ?? draft?.label ?? ''), [amount, setAmount] = useState(expense ? editable(expense.amount) : draft?.amount ? editable(draft.amount) : ''), [iva, setIva] = useState(editable(expense?.iva ?? 16)), [date, setDate] = useState<Day>(expense?.date ?? cut);
  const total = totalOf({amount: toNumber(amount) || 0, iva: toNumber(iva) || 0}), rubrics = [...new Set([...rubricsFor(group), ...(rubric && classify(source) === group ? [rubric] : [])])];
  return <Dialog title={expense ? 'Editar gasto' : 'Registrar gasto'} onClose={onClose}><form onSubmit={event => { event.preventDefault(); attempt(() => {
      update(saveExpense(project, {id: expense?.id ?? newId(), conceptId: expense?.conceptId ?? '', quantity: expense?.quantity ?? draft?.quantity ?? 0, unit: expense?.unit ?? draft?.unit ?? '', date, label: label.trim(), amount: toNumber(amount), iva: iva === '' ? 0 : toNumber(iva), category: composeCategory(group, rubric, bond)}));
      toast('Gasto guardado.'); onClose(); }); }}>
    <div className="form-grid">
      <Field wide label="Descripción" required><input autoFocus={!expense} value={label} maxLength={300} onChange={event => setLabel(event.target.value)} placeholder="Ej. Cemento, grava y arena"/></Field>
      <Field label="Clasificación" required help={<Help title="Clasificación del gasto">Costo directo es lo que se usa en la obra. Oficina central y de campo son gastos indirectos. La utilidad se calcula con esta separación.</Help>}><select value={group} onChange={event => { setGroup(event.target.value); setRubric(''); setBond(''); }}>{GROUPS.filter(item => item !== UNCLASSIFIED || group === UNCLASSIFIED).map(item => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Rubro" required><select value={rubric} onChange={event => setRubric(event.target.value)}><option value="" disabled>Selecciona un rubro</option>{rubrics.map(item => <option key={item}>{item}</option>)}</select></Field>
      {rubric === BONDS && <Field wide label="Tipo de seguro o fianza" required><select value={bond} onChange={event => setBond(event.target.value)}><option value="" disabled>Selecciona un tipo</option>{BOND_TYPES.map(item => <option key={item}>{item}</option>)}</select></Field>}
      <Field label="Importe sin IVA" required><NumberInput value={amount} onChange={setAmount}/></Field><Field label="IVA"><NumberInput value={iva} onChange={setIva} suffix="%"/></Field>
      <DateField label="Fecha" required value={date} onChange={setDate}/></div>
    <p className="form-total"><span>Total con IVA</span><strong>{money(total)}</strong></p><FormError>{error}</FormError>
    <footer className="dialog-actions">{expense && <Button tone="quiet" icon={Trash2} className="first" onClick={() => { update({...project, expenses: project.expenses.filter(item => item.id !== expense.id)}); onClose(); toast('Gasto eliminado.', 'ok', {label: 'Deshacer', run: () => update(project)}); }}>Eliminar</Button>}<Button onClick={onClose}>Cancelar</Button><Button tone="primary" type="submit" disabled={!label.trim() || !rubric || !(toNumber(amount) > 0)}>Guardar gasto</Button></footer></form></Dialog>;
}

export function IncomeDialog({project, entry, onClose}: {project: Project; entry?: CashEntry; onClose(): void}) {
  const {cut, update, toast} = useStore(), {error, attempt} = useErrorText();
  const [category, setCategory] = useState(entry ? incomeCategory(entry) : ''), [label, setLabel] = useState(entry?.label ?? ''), [amount, setAmount] = useState(entry ? editable(entry.amount) : ''), [iva, setIva] = useState(editable(entry ? entry.iva ?? 0 : project.iva ?? 16)), [date, setDate] = useState<Day>(entry?.date ?? cut);
  return <Dialog title={entry ? 'Editar cobro' : 'Registrar cobro'} onClose={onClose}><form onSubmit={event => { event.preventDefault(); attempt(() => { update(saveIncome(project, {id: entry?.id ?? newId(), kind: 'income', category, label: label.trim(), amount: toNumber(amount), iva: iva === '' ? 0 : toNumber(iva), date})); toast('Cobro guardado.'); onClose(); }); }}>
    <div className="form-grid"><Field label="Categoría" required><select value={category} onChange={event => { setCategory(event.target.value); if (!label) setLabel(event.target.value === 'Anticipo' ? 'Anticipo de la obra' : `Estimación ${(project.cash ?? []).filter(item => item.kind === 'income' && incomeCategory(item) === INCOME_CATEGORIES[1]).length + 1}`); }}><option value="" disabled>Selecciona una categoría</option>{INCOME_CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></Field>
      <DateField label="Fecha" required value={date} onChange={setDate}/><Field wide label="Descripción" required><input value={label} maxLength={300} onChange={event => setLabel(event.target.value)} placeholder="Ej. Estimación 1"/></Field>
      <Field label="Importe sin IVA" required><NumberInput value={amount} onChange={setAmount}/></Field><Field label="IVA"><NumberInput value={iva} onChange={setIva} suffix="%"/></Field></div>
    <p className="form-total"><span>Total con IVA</span><strong>{money(totalOf({amount: toNumber(amount) || 0, iva: toNumber(iva) || 0}))}</strong></p><FormError>{error}</FormError>
    <footer className="dialog-actions">{entry && <Button tone="quiet" icon={Trash2} className="first" onClick={() => { update({...project, cash: project.cash!.filter(item => item.id !== entry.id)}); onClose(); toast('Cobro eliminado.', 'ok', {label: 'Deshacer', run: () => update(project)}); }}>Eliminar</Button>}<Button onClick={onClose}>Cancelar</Button><Button tone="primary" type="submit" disabled={!label.trim() || !category || !(toNumber(amount) > 0)}>Guardar cobro</Button></footer></form></Dialog>;
}
