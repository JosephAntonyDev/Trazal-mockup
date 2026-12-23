import type {Day} from './types.ts';

const DAY = 86_400_000;

export const isDay = (value: unknown): value is Day => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export const toDay = (date: Date): Day => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const today = (): Day => toDay(new Date());
export const addDays = (day: Day, amount: number): Day => new Date(Date.parse(day) + amount * DAY).toISOString().slice(0, 10);
/** Días entre dos fechas; 0 si son la misma. */
export const daysBetween = (from: Day, to: Day): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** Duración contando ambos extremos. */
export const duration = (from: Day, to: Day): number => daysBetween(from, to) + 1;
export const clampDay = (day: Day, min: Day, max: Day): Day => day < min ? min : day > max ? max : day;
export const eachDay = (from: Day, to: Day): Day[] => Array.from({length: Math.max(0, duration(from, to))}, (_, index) => addDays(from, index));

/** Acepta 2026-12-22 y 22/12/2026. */
export function parseDay(text: string): Day | null {
  const value = text.trim();
  const local = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(value);
  const day = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : value;
  return isDay(day) ? day : null;
}
