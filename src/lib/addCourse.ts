// Añadir a tus repertorios un curso del catálogo (Conseguir repertorios e Inicio).
import type { PartnerCourse } from '../data/partners';
import { t } from '../i18n';
import { fetchCourse } from './catalog';
import { planStudyImport } from './partnerImport';
import { saveRepertoire } from './store';

/** Devuelve los ids de los repertorios creados. */
export async function addCourse(course: PartnerCourse, colorLabels: { white: string; black: string }): Promise<string[]> {
  const text = await fetchCourse(course.study);
  const plan = planStudyImport(text, course.title, colorLabels, course.color);
  if (plan.length === 0) throw new Error(t('conseguir.sinColor'));
  const ids: string[] = [];
  for (const p of plan) ids.push(await saveRepertoire(p.name, p.repertoire));
  return ids;
}
