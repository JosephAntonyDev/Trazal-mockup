import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {Building2, CalendarRange, ChartSpline, ChevronsUpDown, CircleUserRound, CloudUpload, Download, FileText, HardHat, Menu as MenuIcon, Monitor, Moon, Package, RefreshCw, Search, ShieldCheck, Sun, Upload, Wallet, type LucideIcon} from 'lucide-react';
import {today} from '../core/dates.ts';
import {matches, money, plural} from '../core/format.ts';
import {budgetTotals, validateProjects} from '../core/project.ts';
import type {Profile, Project} from '../core/types.ts';
import {authorOf, useStore, type Section} from '../store.tsx';
import {Button, cx, Dialog, download, Field, FormError, usePopover} from './kit.tsx';
import {useTheme, type Theme} from './theme.tsx';

type Item = {id: Section; label: string; icon: LucideIcon};
export const WORK_SECTIONS: Item[] = [
  {id: 'presupuesto', label: 'Presupuesto', icon: FileText}, {id: 'programa', label: 'Programa', icon: CalendarRange}, {id: 'avance', label: 'Avance real', icon: HardHat},
  {id: 'flujo', label: 'Flujo de efectivo', icon: Wallet}, {id: 'curva', label: 'Curva S', icon: ChartSpline}, {id: 'insumos', label: 'Insumos', icon: Package},
];
const ACCOUNT: Item[] = [{id: 'sincronizacion', label: 'Sincronización', icon: RefreshCw}, {id: 'cuenta', label: 'Mi cuenta', icon: ShieldCheck}, {id: 'perfil', label: 'Mi perfil', icon: CircleUserRound}];
const HOME: Item = {id: 'obras', label: 'Mis obras', icon: Building2};
const PARENT: Partial<Record<Section, Section>> = {obra: 'obras', importar: 'obras', 'importar-obras': 'obras', reporte: 'curva'};

function NavList({items, close}: {items: Item[]; close?: () => void}) {
  const {route, go} = useStore(), current = PARENT[route.section] ?? route.section;
  return <>{items.map(({id, label, icon: Icon}) => <button type="button" key={id} aria-current={current === id ? 'page' : undefined} onClick={() => { go(id); close?.(); }}><Icon size={19} aria-hidden/><span>{label}</span></button>)}</>;
}

function Backup({close}: {close?: () => void}) {
  const {projects, profile, replaceAll, setProfile, go, toast} = useStore(), picker = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<{projects: Project[]; profile?: Profile; name: string} | null>(null);
  const read = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      setIncoming({projects: validateProjects(data).projects, profile: data.profile, name: file.name});
    } catch (error) { toast(error instanceof SyntaxError ? 'El archivo no es un respaldo de Trazal.' : (error as Error).message, 'error'); }
  };
  const restore = () => {
    const before = {projects, profile};
    replaceAll(incoming!.projects);
    if (typeof incoming!.profile?.firstName === 'string') setProfile({...profile, ...incoming!.profile});
    setIncoming(null); close?.(); go('obras');
    toast(`Respaldo restaurado: ${plural(incoming!.projects.length, 'obra', 'obras')}.`, 'ok', {label: 'Deshacer', run: () => { replaceAll(before.projects); setProfile(before.profile); }});
  };
  return <div className="backup">
    <button type="button" onClick={() => { download(new Blob([JSON.stringify({version: 2, projects, profile})], {type: 'application/json'}), `Trazal-respaldo-${today()}.json`); toast('Respaldo guardado en tus descargas.'); }}><Download size={18} aria-hidden/><span>Guardar respaldo</span></button>
    <button type="button" onClick={() => picker.current?.click()}><Upload size={18} aria-hidden/><span>Restaurar respaldo</span></button>
    <input ref={picker} type="file" accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void read(file); }}/>
    {incoming && <Dialog title="Restaurar respaldo" onClose={() => setIncoming(null)}>
      <p>«{incoming.name}» tiene {plural(incoming.projects.length, 'obra', 'obras')}. Al restaurarlo se reemplaza todo lo que ves ahora: {plural(projects.length, 'obra', 'obras')} y tu perfil.</p>
      <p className="muted">Si solo quieres agregar obras sin perder las tuyas, usa «Importar .zip» en Mis obras.</p>
      <footer className="dialog-actions"><Button onClick={() => setIncoming(null)}>Cancelar</Button><Button tone="danger" onClick={restore}>Reemplazar todo</Button></footer>
    </Dialog>}
  </div>;
}

function Sidebar({close}: {close?: () => void}) {
  return <><nav aria-label="Secciones"><h2>Gestión de obras</h2><NavList items={[HOME, ...WORK_SECTIONS]} close={close}/><h2>Cuenta y equipo</h2><NavList items={ACCOUNT} close={close}/></nav>
    <Backup close={close}/><p className="edition">Demostración web · Trazal 0.10<br/>Tus datos se quedan en este navegador.</p></>;
}

function WorkSwitcher() {
  const {projects, work, route, go} = useStore(), {open, close, triggerProps, panelProps} = usePopover(), [query, setQuery] = useState('');
  if (!work) return null;
  const found = projects.filter(item => matches(`${item.name} ${item.type} ${item.dimensions}`, query)).slice(0, 40);
  return <><button type="button" className="switcher" {...triggerProps} onClick={() => setQuery('')}><span><small>Obra</small><strong>{work.name}</strong></span><ChevronsUpDown size={17} aria-hidden/></button>
    <div className="popover switcher-panel" {...panelProps}>{open && <><label className="search"><Search size={17} aria-hidden/><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar obra" aria-label="Buscar obra"/></label>
      <div className="switcher-list">{found.map(item => <button type="button" key={item.id} aria-current={item.id === work.id} onClick={() => { close(); go(route.section === 'reporte' ? 'curva' : route.section, {work: item.id}); }}><strong>{item.name}</strong><small>{item.type} · {money(budgetTotals(item).subtotal)}</small></button>)}{!found.length && <p className="muted">Ninguna obra coincide.</p>}</div></>}</div></>;
}

function ThemeSwitch() {
  const {theme, setTheme} = useTheme(), options: [Theme, string, LucideIcon][] = [['light', 'Tema claro', Sun], ['dark', 'Tema oscuro', Moon], ['system', 'Tema del sistema', Monitor]];
  return <div className="theme-switch" role="group" aria-label="Tema">{options.map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={theme === id} aria-label={label} title={label} onClick={() => setTheme(theme === id ? options[(options.findIndex(option => option[0] === id) + 1) % 3][0] : id)}><Icon size={17}/></button>)}</div>;
}

function Finder({onClose}: {onClose(): void}) {
  const {projects, work, go} = useStore(), [query, setQuery] = useState(''), [active, setActive] = useState(0), list = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const sections = [HOME, ...WORK_SECTIONS, ...ACCOUNT].filter(item => matches(item.label, query)).map(item => ({key: item.id, title: item.label, detail: WORK_SECTIONS.includes(item) ? work?.name ?? '' : 'Ir a la sección', icon: item.icon, run: () => go(item.id)}));
    const works = projects.filter(item => matches(`${item.name} ${item.type} ${item.dimensions}`, query)).slice(0, 8).map(item => ({key: item.id, title: item.name, detail: item.type, icon: Building2, run: () => go('obra', {work: item.id})}));
    const concepts = query.trim().length < 2 ? [] : projects.flatMap(project => project.concepts.filter(concept => matches(`${concept.code} ${concept.description}`, query)).map(concept => ({key: concept.id, title: `${concept.code} · ${concept.description}`, detail: project.name, icon: FileText, run: () => go('programa', {work: project.id, params: {concepto: concept.id}})}))).slice(0, 8);
    return query.trim() ? [...works, ...concepts, ...sections] : [...sections, ...works.slice(0, 4)];
  }, [query, projects, work, go]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({block: 'nearest'}); }, [active]);
  return <Dialog title="Buscar" onClose={onClose}><label className="search search-big"><Search size={20} aria-hidden/><input autoFocus value={query} placeholder="Una obra, un concepto o una sección" aria-label="Buscar en Trazal" onChange={event => { setQuery(event.target.value); setActive(0); }}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(value => Math.max(0, Math.min(results.length - 1, value + (event.key === 'ArrowDown' ? 1 : -1)))); } else if (event.key === 'Enter' && results[active]) { results[active].run(); onClose(); } }}/></label>
    <div className="finder" ref={list}>{results.map((item, index) => <button type="button" key={item.key} className={cx(index === active && 'active')} onMouseEnter={() => setActive(index)} onClick={() => { item.run(); onClose(); }}><item.icon size={18} aria-hidden/><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)}{!results.length && <p className="muted">Nada coincide con «{query}».</p>}</div></Dialog>;
}

/** Cambiar un programa fijo siempre se confirma y queda en el historial. */
function ConfirmEdit() {
  const {pendingEdit, settleEdit, profile, cloud} = useStore(), known = authorOf(profile, cloud);
  const [author, setAuthor] = useState(known), [reason, setReason] = useState(''), [error, setError] = useState('');
  // Sin nombre en el perfil, se conserva el último que se escribió.
  useEffect(() => { setAuthor(typed => known || typed); setReason(''); setError(''); }, [pendingEdit, known]);
  if (!pendingEdit) return null;
  return <Dialog title="¿Seguro que deseas editar el programa fijo?" onClose={() => settleEdit(null)}>
    <form onSubmit={event => { event.preventDefault(); setError(settleEdit({author, reason}) ?? ''); }}>
      <p><strong>{pendingEdit.summary}</strong></p>
      <p>Vas a cambiar lo planeado, no el avance real. El cambio queda en el historial con tu nombre, la fecha y la hora.</p>
      {known ? <p className="muted">Lo registrará {known}.</p> : <Field label="Tu nombre" required hint="Guárdalo en Mi perfil para que no te lo vuelva a pedir."><input value={author} maxLength={120} onChange={event => setAuthor(event.target.value)}/></Field>}
      <Field label="Motivo" hint="Opcional. Ayuda a entender el cambio después."><textarea rows={2} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} placeholder="Ej. El cliente autorizó más superficie"/></Field>
      <FormError>{error}</FormError>
      <footer className="dialog-actions"><Button onClick={() => settleEdit(null)}>Cancelar</Button><Button tone="primary" type="submit">Sí, editar programa</Button></footer>
    </form></Dialog>;
}

export function Shell({children}: {children: ReactNode}) {
  const {route, go, profile, cloud, storageFailed, projects} = useStore(), [drawer, setDrawer] = useState(false), [finder, setFinder] = useState(false), main = useRef<HTMLElement>(null);
  const inWork = ([...WORK_SECTIONS.map(item => item.id), 'obra', 'reporte'].includes(route.section) || route.section === 'importar' && !!route.work) && projects.length > 0;
  const name = authorOf(profile, cloud), initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'T';
  useEffect(() => { main.current?.focus({preventScroll: true}); scrollTo({top: 0, behavior: 'instant'}); }, [route.section, route.work]);
  useEffect(() => {
    const open = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setFinder(true); } };
    addEventListener('keydown', open);
    return () => removeEventListener('keydown', open);
  }, []);
  const current = PARENT[route.section] ?? route.section, mobile: Item[] = [HOME, WORK_SECTIONS[1], WORK_SECTIONS[2], WORK_SECTIONS[3]];
  return <div className="shell">
    <a className="skip" href="#contenido" onClick={event => { event.preventDefault(); main.current?.focus(); }}>Ir al contenido</a>
    <aside className="sidebar"><button type="button" className="brand" onClick={() => go('obras')} aria-label="Trazal, ir a Mis obras"><img src="/brand/horizontal-mono.svg" alt=""/></button><Sidebar/></aside>
    <div className="stage">
      <header className="topbar"><button type="button" className="brand brand-mobile" onClick={() => go('obras')} aria-label="Trazal, ir a Mis obras"><img src="/brand/symbol-mono.svg" alt=""/></button>
        {inWork ? <WorkSwitcher/> : <span className="topbar-title">{name ? `Hola, ${name.split(' ')[0]}` : 'Bienvenido a Trazal'}</span>}
        <div className="topbar-tools"><button type="button" className="finder-open" onClick={() => setFinder(true)} aria-label="Buscar en Trazal"><Search size={17} aria-hidden/><span>Buscar</span><kbd>Ctrl K</kbd></button><ThemeSwitch/>
          {cloud.account && <button type="button" className="round" aria-label="Sincronización" title="Sincronización" onClick={() => go('sincronizacion')}><CloudUpload size={18}/></button>}
          <button type="button" className="avatar" onClick={() => go('perfil')} aria-label="Mi perfil" title={name || 'Mi perfil'}>{initials}</button></div></header>
      {storageFailed && <p className="banner" role="alert">Este navegador no pudo guardar los cambios. Usa «Guardar respaldo» antes de cerrar.</p>}
      <main id="contenido" tabIndex={-1} ref={main} key={`${route.section}/${route.work}`}>{children}</main>
    </div>
    <nav className="dock" aria-label="Secciones principales">{mobile.map(({id, label, icon: Icon}) => <button type="button" key={id} aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}><Icon size={21} aria-hidden/><span>{id === 'obras' ? 'Obras' : label.split(' ')[0]}</span></button>)}<button type="button" onClick={() => setDrawer(true)}><MenuIcon size={21} aria-hidden/><span>Más</span></button></nav>
    {drawer && <Dialog title="Menú" onClose={() => setDrawer(false)}><div className="drawer"><Sidebar close={() => setDrawer(false)}/></div></Dialog>}
    {finder && <Finder onClose={() => setFinder(false)}/>}
    <ConfirmEdit/>
  </div>;
}
