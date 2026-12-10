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

/**
 * Уроки LMS. Один урок = src/content/learn/<курс>/NN-<slug>.md (NN задає порядок).
 * Тексти перенесено з PDF курсу скриптом; практика «Сім днів» і питання щоденника винесені у frontmatter
 * (days, questions), а в тексті на їхньому місці стоять <div data-days> і <div data-journal>, які оживляє src/scripts/learn.ts.
 */
const learn = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/learn', generateId: ({ entry }) => entry.replace(/\.md$/, '') }),
  schema: z.object({
    module: z.number(),
    order: z.number(),
    num: z.string().default(''),
    title: z.string(),
    subtitle: z.string().default(''),
    glyph: z.string().optional(),
    kind: z.enum(['intro', 'rune', 'integration', 'final']),
    facts: z.string().optional(),
    days: z.array(z.string()).default([]),
    questions: z.array(z.string()).default([]),
    free: z.string().optional(),
  }),
});

export const collections = { blog, learn };
