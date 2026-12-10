// Стрічка статей для Telegram-каналів Шени (worker/channel.ts): найстаріші першими,
// текст уже в HTML-розмітці Telegram, обкладинка в JPEG (Telegram показує її як велике прев'ю над текстом).
import { getImage } from 'astro:assets';
import { getPosts, paragraphs, postSlug } from './blog';
import type { Lang } from '../i18n/utils';

const SITE = 'https://shenadji.com';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Рядок markdown → HTML Telegram: прибираємо екранування на початку рядка, **жирний** і *курсив*. */
const line = (l: string) => esc(l.replace(/^\\([#>*+-])/, '$1').replace(/\\([*_`[\]])/g, '$1'))
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');

export async function tgFeed(lang: Lang): Promise<Response> {
  const posts = (await getPosts(lang)).reverse();
  const prefix = lang === 'uk' ? '' : `/${lang}`;
  const items = await Promise.all(posts.map(async (p) => {
    const slug = postSlug(p);
    const img = await getImage({ src: p.data.cover, format: 'jpg', width: 1200 });
    return {
      slug,
      title: p.data.title,
      date: p.data.date.toISOString(),
      url: `${SITE}${prefix}/blog/${slug}/`,
      cover: new URL(img.src, SITE).href,
      text: paragraphs(p.body).map((ls) => ls.map(line).join('\n')).join('\n\n'),
    };
  }));
  return new Response(JSON.stringify(items), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
