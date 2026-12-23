import {duration} from './dates.ts';
import type {Day} from './types.ts';

const currency = new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN'});
const unitPrice = new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN', maximumFractionDigits: 4});
const compact = new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN', notation: 'compact', maximumFractionDigits: 1});
const decimals = new Intl.NumberFormat('es-MX', {maximumFractionDigits: 4});
const at = (day: Day) => new Date(`${day}T12:00:00`);
const date = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('es-MX', options);
  return (day: Day) => formatter.format(at(day)).replaceAll('.', '');
};

export const money = (value: number) => currency.format(value === 0 ? 0 : value);
export const priceText = (value: number) => unitPrice.format(value);
export const shortMoney = (value: number) => compact.format(value);
export const signedMoney = (value: number) => (value > 0 ? '+' : '') + money(value);
export const quantity = (value: number) => decimals.format(value);
/** Un decimal, sin decir 100 % mientras falte algo ni 0 % si ya hay algo. */
export function share(part: number, total: number): number {
  if (!(total > 0) || !(part > 0)) return 0;
  if (part >= total) return 100;
  return Math.max(0.1, Math.min(99.9, Math.round(part / total * 1000) / 10));
}
export const percent = (value: number) => `${value.toLocaleString('es-MX', {maximumFractionDigits: 1})} %`;

export const dayText = date({day: '2-digit', month: '2-digit', year: 'numeric'});
export const dayShort = date({day: 'numeric', month: 'short'});
export const dayLong = date({day: 'numeric', month: 'long', year: 'numeric'});
export const weekday = date({weekday: 'short'});
export const monthText = date({month: 'long', year: 'numeric'});
export const monthShort = date({month: 'short', year: '2-digit'});
export const periodText = (start: Day, end: Day) => start && end ? `${dayText(start)}\u00a0– ${dayText(end)}` : 'Sin fechas';
export const plural = (count: number, one: string, many: string) => `${count.toLocaleString('es-MX')} ${count === 1 ? one : many}`;
export const daysText = (start: Day, end: Day) => plural(duration(start, end), 'día', 'días');
export const momentText = (iso: string) => new Intl.DateTimeFormat('es-MX', {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(iso));

export const plain = (text: string) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
/** Cada palabra buscada debe aparecer, sin distinguir acentos ni mayúsculas. */
export function matches(source: string, query: string): boolean {
  const text = plain(source);
  return plain(query).trim().split(/\s+/).filter(Boolean).every(term => text.includes(term));
}
export const slug = (text: string) => text.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Obra';
