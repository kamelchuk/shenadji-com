import { getCollection, type CollectionEntry } from 'astro:content';
import type { Lang } from '../i18n/utils';

export type Post = CollectionEntry<'blog'>;

/** slug без суфікса мови: «karma.en» → «karma». */
export const postSlug = (p: Post) => p.id.replace(/\.en$/, '');

/** Опубліковані пости мовою lang, найновіші першими. */
export async function getPosts(lang: Lang): Promise<Post[]> {
  const all = await getCollection('blog', (p) => !p.data.draft && p.data.lang === lang);
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** Тіло посту → абзаци (порожній рядок) з рядками всередині (перенос рядка). */
export function paragraphs(body = ''): string[][] {
  return body
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((p) => p.length);
}

export function formatDate(d: Date, lang: Lang): string {
  return d.toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
