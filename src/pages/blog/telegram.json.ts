// Стрічка статей для Telegram-каналу Шени (worker/channel.ts): українські статті, найстаріші першими,
// текст уже в HTML-розмітці Telegram, обкладинка в JPEG (Telegram показує її як велике прев'ю над текстом).
import type { APIRoute } from 'astro';
import { getImage } from 'astro:assets';
import { getPosts, paragraphs, postSlug } from '../../lib/blog';

const SITE = 'https://shenadji.com';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Рядок markdown → HTML Telegram: прибираємо екранування на початку рядка, **жирний** і *курсив*. */
const line = (l: string) => esc(l.replace(/^\\([#>*+-])/, '$1').replace(/\\([*_`[\]])/g, '$1'))
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');

export const GET: APIRoute = async () => {
  const posts = (await getPosts('uk')).reverse();
  const items = await Promise.all(posts.map(async (p) => {
    const slug = postSlug(p);
    const img = await getImage({ src: p.data.cover, format: 'jpg', width: 1200 });
    return {
      slug,
      title: p.data.title,
      date: p.data.date.toISOString(),
      url: `${SITE}/blog/${slug}/`,
      cover: new URL(img.src, SITE).href,
      text: paragraphs(p.body).map((ls) => ls.map(line).join('\n')).join('\n\n'),
    };
  }));
  return new Response(JSON.stringify(items), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
