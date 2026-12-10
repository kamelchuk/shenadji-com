// Стрічка англійських статей для англійського Telegram-каналу Шени (src/lib/tgfeed.ts, worker/channel.ts).
import type { APIRoute } from 'astro';
import { tgFeed } from '../../../lib/tgfeed';

export const GET: APIRoute = () => tgFeed('en');
