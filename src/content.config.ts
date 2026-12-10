import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

/**
 * Блог. Один пост = src/content/blog/<slug>.md (українська) і <slug>.en.md (англійська, lang: 'en').
 * Фото посту: src/assets/blog/<slug>/01.webp, 02.webp… (01 — обкладинка), шлях у frontmatter відносно .md.
 * Тіло: звичайний текст, абзаци через порожній рядок; переноси рядків усередині абзацу зберігаються.
 * Цей формат використовує і Telegram-бот публікацій (він комітить файли в main).
 */
const blog = defineCollection({
  // id = ім'я файлу без .md: «karma» і «karma.en» (стандартний slugify викинув би крапку → «karmaen»).
  loader: glob({ pattern: '**/*.md', base: './src/content/blog', generateId: ({ entry }) => entry.replace(/\.md$/, '') }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      excerpt: z.string(),
      date: z.coerce.date(),
      cover: image(),
      images: z.array(image()).default([]),
      instagram: z.string().url().optional(),
      lang: z.enum(['uk', 'en']).default('uk'),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog };
