import {useMemo, useRef, useState} from 'react';
import {Archive, Building2, ChevronLeft, ChevronRight, Download, FolderInput, MoreVertical, Pencil, Plus, Search, SearchX, Sheet, Sparkles, Trash2} from 'lucide-react';
import {exampleWorks} from '../core/examples.ts';
import {workWorkbook} from '../core/excel-export.ts';
import {matches, money, percent, periodText, plural, share} from '../core/format.ts';
import {writePackage} from '../core/package.ts';
import {budgetTotals, projectMetrics, WORK_TYPES} from '../core/project.ts';
import {workReading, type Tone} from '../core/reading.ts';
import {today} from '../core/dates.ts';
import type {Project} from '../core/types.ts';
import {HOME, useStore} from '../store.tsx';
import {curveImage, packageName} from '../ui/files.ts';
import {Button, Dialog, download, Empty, Help, PlanBar, usePopover} from '../ui/kit.tsx';
import {MiniTape} from '../ui/Tape.tsx';
import {WorkDialog} from './forms.tsx';

const STATUS: Record<string, {label: string; test(tone: Tone, project: Project): boolean}> = {
  late: {label: 'Atrasadas', test: tone => tone === 'late'}, active: {label: 'En tiempo o adelantadas', test: tone => tone === 'onTime' || tone === 'ahead'},
  draft: {label: 'En borrador', test: (_, project) => !project.baseline}, done: {label: 'Terminadas', test: tone => tone === 'done'},
};
const BADGE: Record<Tone, string> = {late: 'late', onTime: 'onTime', ahead: 'ahead', done: 'done', idle: 'idle'};

function CardMenu({project, onEdit, onRemove}: {project: Project; onEdit(): void; onRemove(): void}) {
  const {triggerProps, panelProps, close, open} = usePopover('end');
  return <div className="card-menu"><button type="button" className="btn btn-quiet btn-icon btn-small" aria-label={`Más opciones de ${project.name}`} {...triggerProps}><MoreVertical size={18}/></button>
    <div className="popover menu" {...panelProps}>{open && <><button type="button" onClick={() => { close(); onEdit(); }}><Pencil size={18}/><span>Editar obra</span></button><button type="button" onClick={() => { close(); onRemove(); }}><Trash2 size={18}/><span>Eliminar obra</span></button></>}</div></div>;
}

function Card({project, onEdit, onRemove}: {project: Project; onEdit(): void; onRemove(): void}) {
  const {go, syncState} = useStore(), metrics = projectMetrics(project, today()), reading = workReading(project, metrics), executed = share(metrics.ev, metrics.bac), planned = share(metrics.pv, metrics.bac), sync = syncState(project);
  return <article className="card">
    <div className="card-top"><span title={project.type}>{project.type}</span><span className={`badge badge-${BADGE[reading.tone]}`}>{reading.label}</span></div>
    <h2><button type="button" title={project.name} onClick={() => go('obra', {work: project.id})}>{project.name}</button></h2>
    <p className="card-scope" title={project.dimensions}>{project.dimensions || 'Sin alcance registrado'}</p>
    <div className="card-dates"><span>{periodText(project.start, project.end)}</span></div><MiniTape start={project.start} end={project.end}/>
    <div className="card-progress">{project.baseline ? <><div><span><strong>{percent(executed)}</strong> ejecutado</span><span>Programa: {percent(planned)}</span></div><PlanBar executed={executed} planned={planned} label={`Ejecutado ${percent(executed)}, programado ${percent(planned)}`}/></> : <div><span>Fija el programa para medir su avance</span></div>}</div>
    <dl><dt>Presupuesto sin IVA</dt><dt>{plural(project.concepts.length, 'concepto', 'conceptos')}</dt><dd className="money">{money(metrics.bac)}</dd><dd>{sync !== 'local' && <span className={`badge badge-${sync === 'pending' ? 'pending-sync' : sync}`}>{sync === 'synced' ? 'En la nube' : sync === 'pending' ? 'Por sincronizar' : 'Requiere revisión'}</span>}</dd></dl>
    <div className="card-corner"><CardMenu project={project} onEdit={onEdit} onRemove={onRemove}/></div></article>;
}

/** Siete casillas como máximo, siempre con la primera y la última página. */
function pages(current: number, last: number): (number | null)[] {
  if (last <= 7) return Array.from({length: last}, (_, index) => index + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, null, last];
  if (current >= last - 3) return [1, null, last - 4, last - 3, last - 2, last - 1, last];
  return [1, null, current - 1, current, current + 1, null, last];
}

export function HomeView() {
  const {projects, place, setPlace, go, toast, remove, replaceAll, syncState} = useStore(), top = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<Project | 'new' | null>(null), [removing, setRemoving] = useState<Project | null>(null), [packing, setPacking] = useState('');
  const now = today(), all = useMemo(() => projects.map(project => { const metrics = projectMetrics(project, now); return {project, tone: workReading(project, metrics).tone, budget: metrics.bac}; }), [projects, now]);
  const {search, type, status, sort} = place;
  const inScope = useMemo(() => all.filter(({project}) => (!type || project.type === type) && matches(`${project.name} ${project.type} ${project.dimensions} ${project.concepts.map(concept => `${concept.code} ${concept.description}`).join(' ')}`, search)), [all, search, type]);
  const found = useMemo(() => {
    const list = inScope.filter(({project, tone}) => !status || STATUS[status]?.test(tone, project));
    if (sort === 'name') list.sort((a, b) => a.project.name.localeCompare(b.project.name, 'es'));
    if (sort === 'budget') list.sort((a, b) => b.budget - a.budget);
    if (sort === 'end') list.sort((a, b) => (a.project.end || '9').localeCompare(b.project.end || '9'));
    return list;
  }, [inScope, status, sort]);
  const last = Math.max(1, Math.ceil(found.length / place.size)), page = Math.min(place.page, last), first = (page - 1) * place.size, shown = found.slice(first, first + place.size);
  const total = found.reduce((sum, item) => sum + item.budget, 0), filtered = !!(place.search || place.type || place.status), types = [...new Set([...WORK_TYPES, ...projects.map(project => project.type)])];
  const change = (part: Partial<typeof place>) => setPlace({...place, page: 1, ...part});
  const turn = (next: number) => { change({page: next}); top.current?.scrollIntoView({block: 'start', behavior: 'smooth'}); };
  const count = (key: string) => inScope.filter(({project, tone}) => STATUS[key].test(tone, project)).length;
  const downloadAll = async () => {
    setPacking('Preparando…');
    try {
      const bytes = await writePackage(projects, async project => workWorkbook(project, now, await curveImage(project, now)), done => setPacking(`Preparando ${done} de ${projects.length}…`));
      download(bytes, packageName(), 'application/zip');
      toast(`${plural(projects.length, 'obra guardada', 'obras guardadas')} en un .zip. En la otra computadora, usa «Importar .zip».`);
    } catch (error) { toast((error as Error).message, 'error'); } finally { setPacking(''); }
  };
  const addExamples = () => { replaceAll([...exampleWorks(), ...projects]); toast('Se agregaron 13 obras de ejemplo.'); };
  return <>
    <section className="home-hero"><div><h1>Cada obra, bajo control.</h1><p>Presupuesto, programa, avance y dinero de todas tus obras, en un solo lugar.</p></div>
      <div className="row"><Button icon={Sheet} onClick={() => go('importar', {work: null, params: {nueva: '1'}})}>Importar desde Excel</Button><Button icon={Plus} tone="primary" onClick={() => setForm('new')}>Crear obra</Button></div></section>
    {projects.length > 0 && <section className="portfolio" aria-label="Resumen de tus obras"><div><span>{filtered ? `Presupuesto de ${plural(found.length, 'obra', 'obras')}` : `Presupuesto de tus ${plural(projects.length, 'obra', 'obras')}`}</span><strong>{money(total)}</strong></div>
      {(['late', 'active', 'draft'] as const).map(key => <button type="button" key={key} aria-pressed={place.status === key} onClick={() => change({status: place.status === key ? '' : key})}><span>{STATUS[key].label}</span><strong>{count(key)}</strong></button>)}</section>}
    <div className="home-tools" ref={top}><label className="search"><Search size={18} aria-hidden/><input type="search" value={place.search} onChange={event => change({search: event.target.value})} placeholder="Buscar por obra, alcance o concepto" aria-label="Buscar obras"/></label>
      <select className="select" aria-label="Tipo de obra" value={place.type} onChange={event => change({type: event.target.value})}><option value="">Todos los tipos</option>{types.map(type => <option key={type}>{type}</option>)}</select>
      <select className="select" aria-label="Estado" value={place.status} onChange={event => change({status: event.target.value})}><option value="">Todos los estados</option>{Object.entries(STATUS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select>
      <select className="select" aria-label="Ordenar por" value={place.sort} onChange={event => change({sort: event.target.value})}><option value="recent">Más recientes</option><option value="name">Nombre</option><option value="end">Término más próximo</option><option value="budget">Mayor presupuesto</option></select>
      <span className="row"><Button icon={Archive} onClick={downloadAll} disabled={!!packing || !projects.length}>{packing || 'Descargar todas'}</Button><Button icon={FolderInput} onClick={() => go('importar-obras')}>Importar .zip</Button>
        <Help title="Cambiar de computadora">«Descargar todas» guarda un .zip con tus obras y un Excel de cada una. En la otra computadora, «Importar .zip» las agrega sin borrar lo que ya tengas. Un respaldo es distinto: al restaurarlo reemplaza todo.</Help></span></div>
    {shown.length ? <div className="cards">{shown.map(({project}) => <Card key={project.id} project={project} onEdit={() => setForm(project)} onRemove={() => syncState(project) === 'local' ? setRemoving(project) : toast('Esta obra ya tiene copia en la nube, por eso todavía no se puede eliminar.', 'warn')}/>)}</div>
      : projects.length ? <Empty icon={SearchX} title="No encontramos esa obra." actions={<Button onClick={() => setPlace({...HOME, size: place.size, sort: place.sort})}>Quitar filtros</Button>}>Prueba con otro nombre, alcance, tipo o estado.</Empty>
      : <Empty icon={Building2} title="Tu próxima obra empieza aquí." actions={<><Button icon={Plus} tone="primary" onClick={() => setForm('new')}>Crear obra</Button><Button icon={Sparkles} onClick={addExamples}>Cargar obras de ejemplo</Button></>}>Crea una obra concepto por concepto, impórtala desde tus archivos de Excel o explora Trazal con obras inventadas.</Empty>}
    {found.length > 12 && <footer className="pager"><span className="muted">Mostrando {first + 1}–{first + shown.length} de {found.length}</span><label>Por página <select className="select" value={place.size} onChange={event => change({size: Number(event.target.value)})}>{[12, 24, 48].map(size => <option key={size}>{size}</option>)}</select></label>
      {last > 1 && <nav aria-label="Páginas"><button type="button" aria-label="Página anterior" disabled={page === 1} onClick={() => turn(page - 1)}><ChevronLeft size={19}/></button>{pages(page, last).map((item, index) => item === null ? <span key={`salto-${index}`}>…</span> : <button type="button" key={item} aria-label={`Página ${item}`} aria-current={item === page ? 'page' : undefined} onClick={() => turn(item)}>{item}</button>)}<button type="button" aria-label="Página siguiente" disabled={page === last} onClick={() => turn(page + 1)}><ChevronRight size={19}/></button></nav>}</footer>}
    {projects.some(project => project.example) && <p className="example-note">Las obras de ejemplo son inventadas. <button type="button" className="link" onClick={() => { const before = projects; replaceAll(projects.filter(project => !project.example)); toast('Se quitaron las obras de ejemplo.', 'ok', {label: 'Deshacer', run: () => replaceAll(before)}); }}>Quitarlas y empezar en blanco</button></p>}
    {form && <WorkDialog project={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={project => { if (form === 'new') go('presupuesto', {work: project.id}); }}/>}
    {removing && <Dialog title="¿Eliminar esta obra?" onClose={() => setRemoving(null)}><p>«{removing.name}» se eliminará con su presupuesto de {money(budgetTotals(removing).subtotal)}, su programa, avances, cobros y gastos.</p><footer className="dialog-actions"><Button onClick={() => setRemoving(null)}>Cancelar</Button><Button icon={Download} onClick={async () => download(await workWorkbook(removing, now), `${removing.name}.xlsx`)}>Descargar antes</Button><Button tone="danger" icon={Trash2} onClick={() => { const before = projects; remove(removing.id); setRemoving(null); toast('Obra eliminada.', 'ok', {label: 'Deshacer', run: () => replaceAll(before)}); }}>Eliminar obra</Button></footer></Dialog>}
  </>;
}
