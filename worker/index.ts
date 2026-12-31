import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './types';
import { DriveClient } from './services/drive-client';
import { sameOrigin, session, viewerGate } from './middleware/auth';
import { noStore } from './middleware/cache';
import auth from './routes/auth';
import drive from './routes/drive';
import media from './routes/media';
import uploads from './routes/uploads';
import manage from './routes/manage';
import users from './routes/users';
import workspace from './routes/workspace';
import shares from './routes/shares';
import { gdi } from './routes/gdi';
import {audit} from './services/workspace';
import { settings } from './settings';
import { brand } from './brand';
export { brand };

const app = new Hono<AppEnv>();
app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-origin', referrerPolicy: 'no-referrer', xFrameOptions: 'SAMEORIGIN' }));
// Google Drive Index's region and network blocks run before anything else.
app.use('*', async (c, next) => {
  const s = settings(c.env), cf = (c.req.raw as Request & { cf?: { country?: string; asn?: number } }).cf;
  if ((cf?.country && s.blockedRegions.includes(cf.country.toUpperCase())) || (cf?.asn && s.blockedAsns.includes(cf.asn))) return c.text('Access denied in your region.', 403);
  await next();
});
app.use('*', sameOrigin, session, viewerGate);
app.use('/api/*', noStore);
app.use('*', async (c, next) => {
  // API calls name their drive with `?drive=N` (the N in `/N:/path`).
  const index = Number(c.req.query('drive') || 0);
  c.set('driveIndex', index); c.set('drive', new DriveClient(c.env, index)); await next();
});
app.use('*', gdi);
app.route('/api/auth', auth);
app.route('/api', drive);
app.route('/api', media);
app.route('/', media);
app.route('/api/uploads', uploads);
app.route('/api/manage', manage);
app.route('/api/admin/users', users);
app.route('/api/admin/workspace',workspace);
app.route('/api',shares);
app.notFound(async c => {
  if (c.req.path.startsWith('/api/') || /^\/(raw|thumb)\//.test(c.req.path)) return c.json({ error: 'Route not found.' }, 404);
  return brand(c.env, await c.env.ASSETS.fetch(c.req.raw));
});
app.onError(async (error, c) => {
  const status = error instanceof HTTPException ? error.status : 502;
  if(status>=500)await audit(c,'error','HTTP '+status+' '+c.req.method);
  // Debug mode writes details to the Worker logs (Cloudflare dashboard → Logs), never to visitors.
  if (settings(c.env).debug) console.error(JSON.stringify({ method: c.req.method, path: c.req.path.startsWith('/api/share/') ? '/api/share/[redacted]' : c.req.path, status, error: error instanceof Error ? error.stack || error.message : String(error) }));
  // Never echo upstream bodies or URLs, which can contain Google credentials and upload sessions.
  const extra = error instanceof HTTPException && (error.cause as { passwordRequired?: boolean } | undefined)?.passwordRequired ? { passwordRequired: true } : {};
  return c.json({ error: error instanceof HTTPException ? error.message : 'The service could not complete this request. Try again.', ...extra }, status);
});
export default app;
