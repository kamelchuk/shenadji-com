// Стрічка українських статей для Telegram-каналу Шени (src/lib/tgfeed.ts, worker/channel.ts).
import type { APIRoute } from 'astro';
import { tgFeed } from '../../lib/tgfeed';

export const GET: APIRoute = () => tgFeed('uk');
