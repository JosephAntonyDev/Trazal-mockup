import {useMemo, useState} from 'react';
import {Download, FileText, Pencil, Plus, Search, SearchX, Sheet} from 'lucide-react';
import {budgetWorkbook} from '../core/excel-export.ts';
import {daysText, matches, money, percent, periodText, plural, priceText, quantity} from '../core/format.ts';
import {budgetTotals, conceptTotal, roundMoney, unitPriceOf} from '../core/project.ts';
import type {Concept, Project} from '../core/types.ts';
import {useStore} from '../store.tsx';
import {ProgramState, useMore} from '../ui/bits.tsx';
import {fileName} from '../ui/files.ts';
import {Button, download, Empty, PageHead} from '../ui/kit.tsx';
import {ConceptDialog, WorkDialog} from './forms.tsx';

export function BudgetView({work}: {work: Project}) {
  const {projects, route, go, toast} = useStore(), every = route.params.get('obra') === 'todas', [query, setQuery] = useState(''), [sort, setSort] = useState('order');
  const [form, setForm] = useState<{project: Project; concept?: Concept} | null>(null), [editing, setEditing] = useState(false);
  const source = every ? projects : [work], totals = budgetTotals(work), all = every ? roundMoney(projects.reduce((sum, project) => sum + budgetTotals(project).subtotal, 0)) : totals.subtotal;
  const lines = useMemo(() => {
    const list = source.flatMap(project => { const total = budgetTotals(project).subtotal; return project.concepts.map(concept => ({project, concept, amount: conceptTotal(concept), part: total ? conceptTotal(concept) / total * 100 : 0})); }).filter(({project, concept}) => matches(`${concept.code} ${concept.description} ${every ? project.name : ''}`, query));
    if (sort === 'amount') list.sort((a, b) => b.amount - a.amount);
    if (sort === 'date') list.sort((a, b) => (a.concept.start || '9').localeCompare(b.concept.start || '9'));
    return list;
  }, [source.length, projects, work, every, query, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const {shown, more} = useMore(lines), max = Math.max(1, ...lines.map(line => line.part)), found = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0));
  const save = async () => { try { download(await budgetWorkbook(work), fileName(work, 'Presupuesto')); toast('Presupuesto descargado en Excel.'); } catch (error) { toast((error as Error).message, 'error'); } };
  return <>
    <PageHead title="Presupuesto" lead={every ? `Los conceptos de tus ${plural(projects.length, 'obra', 'obras')}, en una sola lista.` : 'Qué se va a construir, cuánto y a qué precio. Los importes no incluyen IVA.'} actions={!every && <><Button icon={Download} onClick={save} disabled={!work.concepts.length} title="Guarda un Excel con conceptos, precios y totales">Descargar Excel</Button><Button icon={Sheet} onClick={() => go('importar')} title="Trae conceptos de un archivo tuyo">Importar desde Excel</Button><Button icon={Plus} tone="primary" onClick={() => setForm({project: work})}>Agregar concepto</Button></>}/>
    <section className="totals"><div className="totals-main"><span>{every ? 'Presupuesto de todas las obras, sin IVA' : 'Total con IVA'}</span><strong>{every ? money(all) : totals.total === null ? 'IVA por definir' : money(totals.total)}</strong></div>
      {!every && <><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div><div><span>IVA {work.iva === null ? '' : percent(work.iva)}</span><strong>{totals.tax === null ? <button type="button" className="link" onClick={() => setEditing(true)}>Definir</button> : money(totals.tax)}</strong></div></>}
      <div><span>Conceptos</span><strong>{lines.length === source.reduce((sum, project) => sum + project.concepts.length, 0) ? lines.length : `${lines.length} encontrados`}</strong></div></section>
    <section className="panel"><header><div className="segmented flat" role="group" aria-label="Alcance"><button type="button" aria-pressed={!every} onClick={() => go('presupuesto', {replace: true})}>Esta obra</button><button type="button" aria-pressed={every} onClick={() => go('presupuesto', {params: {obra: 'todas'}, replace: true})}>Todas las obras</button></div>{!every && <ProgramState project={work}/>}
        <label className="search push"><Search size={17} aria-hidden/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Clave o descripción" aria-label="Buscar conceptos"/></label><select className="select" aria-label="Ordenar conceptos" value={sort} onChange={event => setSort(event.target.value)}><option value="order">Orden del catálogo</option><option value="amount">Mayor importe</option><option value="date">Fecha de inicio</option></select></header>
      {!lines.length ? query ? <Empty icon={SearchX} title="Ningún concepto coincide." actions={<Button onClick={() => setQuery('')}>Quitar búsqueda</Button>}>Prueba con otra clave o palabra.</Empty>
        : <Empty icon={FileText} title="Aún no hay conceptos." actions={<><Button tone="primary" icon={Plus} onClick={() => setForm({project: work})}>Agregar concepto</Button><Button icon={Sheet} onClick={() => go('importar')}>Importar desde Excel</Button></>}>Agrégalos uno por uno o trae tu catálogo desde Excel.</Empty>
        : <table className="table"><thead><tr><th>Concepto</th><th>Período</th><th className="num">Cantidad</th><th className="num">P. unitario</th><th className="num">Importe</th><th>% de la obra</th><th><span className="sr">Editar</span></th></tr></thead>
          <tbody>{shown.map(({project, concept, amount, part}) => <tr key={concept.id}><td className="cell-main"><b>{concept.code}</b><span title={concept.description}>{concept.description}</span>{every && <button type="button" className="link small" onClick={() => go('presupuesto', {work: project.id})}>{project.name}</button>}</td>
            <td data-label="Período"><span className="nowrap">{concept.start ? periodText(concept.start, concept.end) : 'Sin fechas'}</span>{concept.start && <small>{daysText(concept.start, concept.end)}</small>}</td><td data-label="Cantidad" className="num">{quantity(concept.quantity)} <small>{concept.unit}</small></td><td data-label="P. unitario" className="num">{concept.price ? priceText(unitPriceOf(concept)) : <span className="badge">Por definir</span>}</td><td data-label="Importe" className="num"><strong>{money(amount)}</strong></td>
            <td data-label="% de la obra"><span className="weight"><i style={{width: `${part / max * 100}%`}}/></span><small>{percent(Math.round(part * 10) / 10)}</small></td><td className="cell-action"><Button small icon={Pencil} tone="quiet" aria-label={`Editar ${concept.code}`} title="Editar concepto" onClick={() => setForm({project, concept})}/></td></tr>)}</tbody>
          <tfoot><tr><td colSpan={4}>{query ? 'Suma de lo encontrado' : 'Subtotal sin IVA'}</td><td className="num" colSpan={1}><strong>{money(found)}</strong></td><td colSpan={2}/></tr></tfoot></table>}{more}</section>
    {form && <ConceptDialog project={form.project} concept={form.concept} onClose={() => setForm(null)}/>}{editing && <WorkDialog project={work} onClose={() => setEditing(false)}/>}
  </>;
}
