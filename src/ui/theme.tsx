import {createContext, useContext, useEffect, useMemo, useState, type ReactNode} from 'react';

export type Theme = 'light' | 'dark' | 'system';
export type Lite = 'auto' | 'on' | 'off';
const THEME = 'trazal-theme-v1', LITE = 'trazal-ligero-v1';

function read<T extends string>(key: string, options: readonly T[], fallback: T): T {
  try { const value = localStorage.getItem(key) as T; return options.includes(value) ? value : fallback; } catch { return fallback; }
}
function write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* Se conserva durante la sesión. */ } }
const readTheme = () => read<Theme>(THEME, ['light', 'dark', 'system'], 'system');
const readLite = () => read<Lite>(LITE, ['auto', 'on', 'off'], 'auto');
const slowDevice = () => ((navigator as {deviceMemory?: number}).deviceMemory ?? 8) <= 4 && navigator.hardwareConcurrency <= 4;

function apply(theme: Theme, lite: Lite) {
  const root = document.documentElement;
  root.dataset.theme = theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : theme;
  root.dataset.lite = String(lite === 'on' || lite === 'auto' && slowDevice());
}
// Antes de que React dibuje, para no mostrar un destello del otro tema.
apply(readTheme(), readLite());

const Context = createContext<{theme: Theme; lite: Lite; setTheme(value: Theme): void; setLite(value: Lite): void}>(null!);

export function ThemeProvider({children}: {children: ReactNode}) {
  const [theme, setTheme] = useState(readTheme), [lite, setLite] = useState(readLite);
  useEffect(() => {
    apply(theme, lite);
    const system = matchMedia('(prefers-color-scheme: dark)'), update = () => apply(theme, lite);
    const sync = (event: StorageEvent) => { if (event.key === THEME || event.key === LITE) { setTheme(readTheme()); setLite(readLite()); } };
    system.addEventListener('change', update);
    window.addEventListener('storage', sync);
    return () => { system.removeEventListener('change', update); window.removeEventListener('storage', sync); };
  }, [theme, lite]);
  const value = useMemo(() => ({theme, lite, setTheme: (next: Theme) => { write(THEME, next); setTheme(next); }, setLite: (next: Lite) => { write(LITE, next); setLite(next); }}), [theme, lite]);
  return <Context value={value}>{children}</Context>;
}
export const useTheme = () => useContext(Context);
