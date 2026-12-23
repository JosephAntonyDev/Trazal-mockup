import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {clampDay, daysBetween, isDay, today} from './core/dates.ts';
import {exampleWorks} from './core/examples.ts';
import {fingerprint} from './core/package.ts';
import {lastActivity, validateProjects} from './core/project.ts';
import type {Day, Profile, ProgramEdit, Project} from './core/types.ts';

const WORKS = 'trazal-projects-v2', PROFILE = 'trazal-profile-v1', CLOUD = 'trazal-nube-v1', PLACE = 'trazal-lugar-v1';

export const SECTIONS = ['obras', 'obra', 'presupuesto', 'programa', 'avance', 'flujo', 'curva', 'insumos', 'sincronizacion', 'cuenta', 'perfil', 'importar', 'importar-obras', 'reporte'] as const;
export type Section = typeof SECTIONS[number];
export interface Route {section: Section; work: string | null; params: URLSearchParams}

export interface Account {name: string; email: string; provider: 'google' | 'correo'}
export interface Cloud {account: Account | null; copies: Record<string, {hash: string; at: string}>; conflicts: string[]; lastSync: string | null}
export type SyncState = 'local' | 'synced' | 'pending' | 'review';
export interface HomePlace {search: string; type: string; status: string; sort: string; page: number; size: number}

type ToastTone = 'ok' | 'warn' | 'error';
interface Toast {id: number; text: string; tone: ToastTone; action?: {label: string; run(): void}}

interface Store {
  projects: Project[];
  work: Project | null;
  route: Route;
  go(section: Section, options?: {work?: string | null; params?: Record<string, string>; replace?: boolean}): void;
  update(project: Project): void;
  replaceAll(projects: Project[]): void;
  remove(id: string): void;
  cut: Day;
  setCut(day: Day): void;
  range: {min: Day; max: Day};
  profile: Profile;
  setProfile(profile: Profile): void;
  cloud: Cloud;
  setCloud(cloud: Cloud): void;
  syncState(project: Project): SyncState;
  toast(text: string, tone?: ToastTone, action?: Toast['action']): void;
  toasts: Toast[];
  dismiss(id: number): void;
  /** Pide confirmación antes de cambiar un programa fijo; en borrador aplica el cambio directamente. */
  guard(project: Project, summary: string, apply: (edit?: ProgramEdit) => Project, done?: (project: Project) => void): void;
  pendingEdit: PendingEdit | null;
  settleEdit(edit: ProgramEdit | null): string | null;
  place: HomePlace;
  setPlace(place: HomePlace): void;
  storageFailed: boolean;
}
interface PendingEdit {summary: string; apply(edit: ProgramEdit): Project; done?(project: Project): void}

const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);

function readJson<T>(key: string, fallback: T, storage: 'localStorage' | 'sessionStorage' = 'localStorage'): T {
  try { const text = window[storage].getItem(key); return text ? {...fallback, ...JSON.parse(text)} : fallback; } catch { return fallback; }
}
function loadWorks(): {projects: Project[]; damaged: boolean} {
  let text: string | null = null;
  try { text = localStorage.getItem(WORKS); } catch { /* Sin almacenamiento, la demostración vive en memoria. */ }
  if (text === null) return {projects: exampleWorks(), damaged: false};
  try { return {projects: validateProjects(JSON.parse(text)).projects, damaged: false}; }
  catch {
    // Lo ilegible se aparta antes de guardar encima.
    try { localStorage.setItem(`${WORKS}-dañado`, text); } catch { /* Sin espacio para apartarlo. */ }
    return {projects: [], damaged: true};
  }
}
function parseRoute(): Route {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?'), [section, work] = path.split('/');
  return {section: (SECTIONS as readonly string[]).includes(section) ? section as Section : 'obras', work: work ? decodeURIComponent(work) : null, params: new URLSearchParams(query)};
}
/** Días que tiene sentido consultar: el período de la obra y lo que haya pasado después. */
function cutRange(project: Project | null): {min: Day; max: Day} {
  const now = today();
  if (!project || !isDay(project.start) || !isDay(project.end)) return {min: now, max: now};
  const late = now > project.end && daysBetween(project.end, now) <= 60 ? now : project.end;
  const last = [project.end, lastActivity(project), late].sort().at(-1)!;
  const first = [project.start, ...project.expenses.map(item => item.date), ...(project.cash ?? []).map(item => item.date)].sort()[0];
  return {min: first, max: last};
}

const EMPTY_PROFILE: Profile = {firstName: '', lastName: '', email: '', phone: '', company: ''};
const EMPTY_CLOUD: Cloud = {account: null, copies: {}, conflicts: [], lastSync: null};
export const HOME: HomePlace = {search: '', type: '', status: '', sort: 'recent', page: 1, size: 12};

export function StoreProvider({children}: {children: ReactNode}) {
  const [initial] = useState(loadWorks);
  const [projects, setProjects] = useState(initial.projects);
  const [route, setRoute] = useState(parseRoute);
  const [lastWork, setLastWork] = useState<string | null>(route.work);
  const [cuts, setCuts] = useState<Record<string, Day>>({});
  const [profile, storeProfile] = useState(() => readJson(PROFILE, EMPTY_PROFILE));
  const [cloud, storeCloud] = useState(() => readJson(CLOUD, EMPTY_CLOUD));
  const [place, storePlace] = useState(() => readJson(PLACE, HOME, 'sessionStorage'));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingEdit, setPendingEdit] = useState<PendingEdit | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const nextToast = useRef(1);

  const persist = useCallback((key: string, value: unknown) => {
    try { localStorage.setItem(key, JSON.stringify(value)); setStorageFailed(false); } catch { setStorageFailed(true); }
  }, []);
  useEffect(() => { if (!initial.damaged || projects.length) persist(WORKS, {version: 2, projects}); }, [projects, persist, initial]);
  useEffect(() => {
    const follow = () => { const next = parseRoute(); setRoute(next); if (next.work) setLastWork(next.work); };
    // Otra pestaña guardó cambios: se toman para no sobrescribirlos.
    const sync = (event: StorageEvent) => { if (event.key === WORKS && event.newValue) try { setProjects(validateProjects(JSON.parse(event.newValue)).projects); } catch { /* Se conserva lo de esta pestaña. */ } };
    window.addEventListener('hashchange', follow);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('hashchange', follow); window.removeEventListener('storage', sync); };
  }, []);

  const dismiss = useCallback((id: number) => setToasts(items => items.filter(item => item.id !== id)), []);
  const toast = useCallback<Store['toast']>((text, tone = 'ok', action) => {
    const id = nextToast.current++;
    setToasts(items => [...items.filter(item => item.text !== text).slice(-2), {id, text, tone, action}]);
    setTimeout(() => dismiss(id), action || tone !== 'ok' ? 8000 : 4500);
  }, [dismiss]);

  const work = useMemo(() => projects.find(item => item.id === (route.work ?? lastWork)) ?? projects[0] ?? null, [projects, route.work, lastWork]);
  const range = useMemo(() => cutRange(work), [work]);
  const cut = clampDay(work && cuts[work.id] || today(), range.min, range.max);

  const go = useCallback<Store['go']>((section, options = {}) => {
    const global = ['obras', 'sincronizacion', 'cuenta', 'perfil', 'importar-obras'].includes(section);
    const id = options.work === null || global ? null : options.work ?? work?.id;
    const query = new URLSearchParams(options.params).toString();
    const hash = `#/${section}${id ? `/${encodeURIComponent(id)}` : ''}${query ? `?${query}` : ''}`;
    if (hash === location.hash) return;
    if (options.replace) { history.replaceState(null, '', hash); setRoute(parseRoute()); } else location.hash = hash;
  }, [work?.id]);

  const update = useCallback((project: Project) => setProjects(items => items.some(item => item.id === project.id) ? items.map(item => item.id === project.id ? project : item) : [project, ...items]), []);
  const guard = useCallback<Store['guard']>((project, summary, apply, done) => {
    if (project.baseline) { setPendingEdit({summary, apply, done}); return; }
    const next = apply();
    update(next);
    done?.(next);
  }, [update]);
  const settleEdit = useCallback((edit: ProgramEdit | null) => {
    if (!edit || !pendingEdit) { setPendingEdit(null); return null; }
    try {
      const next = pendingEdit.apply(edit);
      update(next);
      setPendingEdit(null);
      pendingEdit.done?.(next);
      return null;
    } catch (error) { return (error as Error).message; }
  }, [pendingEdit, update]);

  const value: Store = {
    projects, work, route, go, update, range, cut, profile, cloud, toast, toasts, dismiss, guard, pendingEdit, settleEdit, place, storageFailed,
    replaceAll: setProjects,
    remove: id => setProjects(items => items.filter(item => item.id !== id)),
    setCut: day => { if (work) setCuts(items => ({...items, [work.id]: day})); },
    setProfile: next => { storeProfile(next); persist(PROFILE, next); },
    setCloud: next => { storeCloud(next); persist(CLOUD, next); },
    setPlace: next => { storePlace(next); try { sessionStorage.setItem(PLACE, JSON.stringify(next)); } catch { /* Solo se pierde el lugar. */ } },
    syncState: project => {
      const copy = cloud.copies[project.id];
      if (!cloud.account || !copy) return 'local';
      return cloud.conflicts.includes(project.id) ? 'review' : copy.hash === hashOf(project) ? 'synced' : 'pending';
    },
  };
  useEffect(() => { if (initial.damaged) toast('No se pudieron leer tus obras guardadas. Restaura un respaldo para recuperarlas.', 'error'); }, [initial, toast]);
  return <Context value={value}>{children}</Context>;
}

/** Huella corta: solo sirve para saber si la obra cambió desde la última copia. */
export function hashOf(project: Project): string {
  let hash = 5381;
  for (const char of fingerprint(project)) hash = (hash * 33 ^ char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}
export const authorOf = (profile: Profile, cloud: Cloud) => `${profile.firstName} ${profile.lastName}`.trim() || cloud.account?.name || '';
