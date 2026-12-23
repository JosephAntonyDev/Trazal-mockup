import readExcel from 'read-excel-file/universal';
import type {Book} from '../core/excel-import.ts';
import {monthShort, shortMoney, slug} from '../core/format.ts';
import {projectMetrics, projectSeries} from '../core/project.ts';
import {today} from '../core/dates.ts';
import type {Day, Project} from '../core/types.ts';

const MAX = 15_000_000;
export async function readBook(file: File): Promise<Book> {
  if (/\.xls$/i.test(file.name)) throw new Error(`«${file.name}» es un Excel antiguo. Ábrelo y guárdalo como .xlsx; la aplicación de Windows sí lee .xls.`);
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`«${file.name}» no es un archivo .xlsx.`);
  if (file.size > MAX) throw new Error(`«${file.name}» pesa más de 15 MB.`);
  try { return {name: file.name, sheets: (await readExcel(file)).map(sheet => ({name: sheet.sheet, data: sheet.data as unknown[][]}))}; }
  catch { throw new Error(`No se pudo leer «${file.name}». Ábrelo en Excel, guárdalo de nuevo e inténtalo otra vez.`); }
}

/** Imagen de la Curva S para el libro de Excel. */
export async function curveImage(project: Project, cut: Day): Promise<Blob | undefined> {
  const metrics = projectMetrics(project, cut), points = projectSeries(project, cut);
  if (points.length < 2 || !metrics.hasProgram && !metrics.hasExpenses) return undefined;
  const width = 960, height = 420, scale = 2, left = 84, right = 24, top = 52, bottom = 40, canvas = document.createElement('canvas'), draw = canvas.getContext('2d');
  if (!draw) return undefined;
  canvas.width = width * scale; canvas.height = height * scale; draw.scale(scale, scale);
  draw.fillStyle = '#FFFFFF'; draw.fillRect(0, 0, width, height); draw.font = '600 13px "DM Sans", sans-serif';
  const max = Math.max(1, ...points.map(point => Math.max(point.pv, point.ev ?? 0, point.ac ?? 0))) * 1.05;
  const x = (index: number) => left + index / (points.length - 1) * (width - left - right), y = (value: number) => height - bottom - value / max * (height - top - bottom);
  for (let line = 0; line <= 4; line++) { const value = max * line / 4; draw.strokeStyle = '#DFDDCB'; draw.beginPath(); draw.moveTo(left, y(value)); draw.lineTo(width - right, y(value)); draw.stroke(); draw.fillStyle = '#62644D'; draw.textAlign = 'right'; draw.fillText(shortMoney(value), left - 10, y(value) + 4); }
  draw.textAlign = 'left';
  points.forEach((point, index) => { if (point.date.endsWith('-01') && width - x(index) > 70) draw.fillText(monthShort(point.date), x(index) + 4, height - 14); });
  const series = [['Programado', '#2A6FBB', (point: typeof points[0]) => metrics.hasProgram ? point.pv : null], ['Ejecutado', '#3BA675', (point: typeof points[0]) => point.ev], ['Gastado', '#B0391A', (point: typeof points[0]) => point.ac]] as const;
  series.forEach(([name, color, pick], order) => {
    draw.fillStyle = color; draw.fillRect(left + order * 140, 22, 18, 4); draw.fillStyle = '#282820'; draw.fillText(name, left + order * 140 + 26, 28);
    draw.strokeStyle = color; draw.lineWidth = 2.5; draw.beginPath();
    let started = false;
    points.forEach((point, index) => { const value = pick(point); if (value === null) return; if (started) draw.lineTo(x(index), y(value)); else { draw.moveTo(x(index), y(value)); started = true; } });
    draw.stroke();
  });
  const position = points.findIndex(point => point.date === cut);
  if (position >= 0) { draw.setLineDash([5, 4]); draw.lineWidth = 1.5; draw.strokeStyle = '#282820'; draw.beginPath(); draw.moveTo(x(position), top - 8); draw.lineTo(x(position), height - bottom); draw.stroke(); }
  // toBlob espera a que el navegador esté desocupado y puede tardar segundos; esto es inmediato.
  const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), char => char.charCodeAt(0));
  return new Blob([bytes], {type: 'image/png'});
}
export const fileName = (project: Project, kind: string) => `${slug(project.name)} - ${kind}.xlsx`;
export const packageName = () => `Trazal-mis-obras-${today()}.zip`;
