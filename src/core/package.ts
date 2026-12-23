import {strFromU8, strToU8, unzipSync, zipSync, type Zippable} from 'fflate';
import {fail, validateProjects} from './project.ts';
import {slug} from './format.ts';
import type {Project} from './types.ts';

const DATA = 'trazal-obras.json';
const README = `Tus obras de Trazal

Para abrirlas en otra computadora: entra a Mis obras y elige «Importar .zip».
La carpeta Excel contiene un libro por obra, para consultarlas sin Trazal.
Este archivo no tiene contraseña e incluye los importes de tus obras.
`;

export async function writePackage(projects: Project[], workbook: (project: Project) => Promise<Blob>, onProgress?: (done: number) => void): Promise<Uint8Array> {
  if (!projects.length) fail('Todavía no tienes obras para descargar.');
  const files: Zippable = {[DATA]: strToU8(JSON.stringify({version: 2, projects})), 'LEEME.txt': strToU8('\uFEFF' + README)}, used = new Set<string>();
  for (const [index, project] of projects.entries()) {
    const base = slug(project.name);
    let name = base;
    for (let copy = 2; used.has(name.toLowerCase()); copy++) name = `${base} (${copy})`;
    used.add(name.toLowerCase());
    // Un .xlsx ya está comprimido.
    files[`Excel/${name}.xlsx`] = [new Uint8Array(await (await workbook(project)).arrayBuffer()), {level: 0}];
    onProgress?.(index + 1);
  }
  return zipSync(files, {level: 6});
}

export function readPackage(bytes: Uint8Array): Project[] {
  let content: Uint8Array | undefined;
  try { content = unzipSync(bytes, {filter: file => file.name === DATA && file.originalSize < 200_000_000})[DATA]; }
  catch { return fail('El archivo está dañado o no es un .zip.'); }
  if (!content) return fail('Este .zip no viene de «Descargar todas». Elige el que guardaste desde Mis obras.');
  try { return validateProjects(JSON.parse(strFromU8(content))).projects; }
  catch (error) { return fail(error instanceof SyntaxError ? 'El archivo está dañado y no se puede leer.' : (error as Error).message); }
}

export type PackageState = 'new' | 'same' | 'different' | 'cloud';
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
export const fingerprint = (project: Project) => JSON.stringify(canonical(project));

export function comparePackage(incoming: Project[], current: Project[], inCloud: (id: string) => boolean): {project: Project; state: PackageState}[] {
  return incoming.map(project => {
    const own = current.find(item => item.id === project.id);
    return {project, state: !own ? 'new' : fingerprint(own) === fingerprint(project) ? 'same' : inCloud(project.id) ? 'cloud' : 'different'};
  });
}
/** Las obras nuevas se agregan; solo se reemplazan las que se pidieron. */
export function mergePackage(current: Project[], chosen: Project[]): Project[] {
  const incoming = new Map(chosen.map(project => [project.id, project]));
  const kept = current.map(project => { const other = incoming.get(project.id); incoming.delete(project.id); return other ?? project; });
  return [...kept, ...incoming.values()];
}
