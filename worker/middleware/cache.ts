import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types';
export const noStore = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  if (!/^\/api\/(raw|thumb|export)\//.test(c.req.path)) c.header('Cache-Control', 'no-store');
});
export { CACHE_TTL } from '../services/cache-store';
