// Уроки LMS з колекції learn: порядок, модулі, сусідні уроки.
import { getCollection, type CollectionEntry } from 'astro:content';
import { COURSES, type Course } from '../data/courses';

export type Lesson = CollectionEntry<'learn'> & { slug: string; course: string };

export async function courseLessons(courseId: string): Promise<Lesson[]> {
  const all = await getCollection('learn', (e) => e.id.startsWith(`${courseId}/`));
  return all
    .map((e) => Object.assign(e, { course: courseId, slug: e.id.split('/')[1].replace(/^\d+-/, '') }))
    .sort((a, b) => a.data.order - b.data.order);
}

/** Підпис уроку в списку: «Урок 1», «0.3», «Інтеграція». */
export function lessonLabel(l: Lesson): string {
  if (l.data.kind === 'rune') return `Урок ${l.data.num}`;
  if (l.data.kind === 'integration') return 'Інтеграція';
  if (l.data.kind === 'final') return 'Фінал';
  return l.data.num ? `Урок ${l.data.num}` : 'Вступ';
}

export function moduleOf(course: Course, n: number) {
  return course.modules.find((m) => m.n === n)!;
}

export { COURSES };
