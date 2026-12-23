import {money, percent, share} from './format.ts';
import type {ConceptRow, Metrics} from './project.ts';
import type {Project} from './types.ts';

export type Tone = 'late' | 'onTime' | 'ahead' | 'done' | 'idle';

/** Cómo va la obra al corte, en una frase. La misma en todas las pantallas. */
export function workReading(project: Project, metrics: Metrics): {tone: Tone; label: string; text: string} {
  const executed = percent(share(metrics.ev, metrics.bac)), planned = percent(share(metrics.pv, metrics.bac));
  if (!project.concepts.length) return {tone: 'idle', label: 'Sin conceptos', text: 'Agrega conceptos al presupuesto para empezar.'};
  if (!project.baseline) return {tone: 'idle', label: 'Borrador', text: 'Fija el programa para medir cómo va la obra.'};
  if (metrics.finished) return {tone: 'done', label: 'Terminada', text: 'Obra terminada: todos los conceptos están al 100 %.'};
  if (!metrics.hasProgress) return metrics.pv > 0
    ? {tone: 'late', label: 'Sin avance', text: `Aún no hay avance registrado a esta fecha; el programa marca ${planned}.`}
    : {tone: 'idle', label: 'Por iniciar', text: 'La obra aún no debía comenzar a esta fecha.'};
  if (metrics.pv <= 0) return {tone: 'ahead', label: 'Adelantada', text: `La obra va adelantada: lleva ${executed} y el programa aún no comenzaba.`};
  const index = metrics.ev / metrics.pv;
  if (index < 0.995) return {tone: 'late', label: 'Atrasada', text: `La obra va atrasada: lleva ${executed} y el programa marca ${planned}.`};
  if (index > 1.005) return {tone: 'ahead', label: 'Adelantada', text: `La obra va adelantada: lleva ${executed} y el programa marca ${planned}.`};
  return {tone: 'onTime', label: 'En tiempo', text: `La obra va conforme al programa: lleva ${executed}.`};
}

export function curveReading(metrics: Metrics): string {
  if (!metrics.hasProgram) return metrics.hasExpenses ? 'Solo hay gastos: fija el programa para comparar.' : 'Fija el programa para ver la Curva S.';
  if (!metrics.hasProgress) return 'Falta avance real a esta fecha para saber cómo va la obra.';
  const difference = metrics.ev - metrics.pv;
  const time = metrics.spi !== null && metrics.spi < 0.995 ? `La obra va atrasada: faltan ${money(-difference)} por ejecutar`
    : difference > 0 && !(metrics.spi !== null && metrics.spi <= 1.005) ? `La obra va adelantada por ${money(difference)}` : 'La obra va conforme al programa';
  return !metrics.hasExpenses ? `${time}.` : `${time}${metrics.ac > metrics.ev ? ', y se ha gastado más de lo ejecutado.' : ', y el gasto está dentro de lo ejecutado.'}`;
}

export const rowDifference = (row: ConceptRow) => Math.round((row.executedAmount - row.plannedAmount) * 100) / 100;
