import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { DRIVE_PATH, COMMAND } from '../paths';
import { HTTPException } from 'hono/http-exception';
import { getCookie } from 'hono/cookie';
import type { AppEnv, Env } from '../types';
import { settings, emailAllowed } from '../settings';
import { MEMBER_COOKIE, readMember } from '../services/managed-users';
import type { UserPermission } from '../../shared/types';
import { tokenKey } from '../services/oauth';
export const COOKIE = 'amaterasu_admin';
export const VIEWER_COOKIE = 'amaterasu_viewer';
/** Default session length; SESSION_DAYS overrides it. */
export const SESSION_TTL = 8 * 60 * 60;
const encoder = new TextEncoder();
export function base64url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
export function unbase64url(value: string) { return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)); }
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))));
  // Workers provides timingSafeEqual; the fixed-length fallback also supports Node test execution.
  if ('timingSafeEqual' in crypto.subtle) return crypto.subtle.timingSafeEqual(x, y);
  const left = new Uint8Array(x), right = new Uint8Array(y);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}
async function hmacKey(parts: (string | undefined)[]) {
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', encoder.encode(parts.map(p => p || '').join('\0'))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
// Each key covers the credentials it grants, so changing any of them signs everyone out.
const sessionKey = (env: Env) => hmacKey(['amaterasu-session', env.ADMIN_USERNAME || 'admin', env.ADMIN_PASSWORD, settings(env).adminEmails.join(',')]);
const viewerKey = (env: Env) => { const s = settings(env); return hmacKey(['amaterasu-viewer', JSON.stringify(s.viewers), s.googleViewers.join(','), s.adminEmails.join(','), tokenKey(env)]); };
const sign = async (key: CryptoKey, text: string) => base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text))));
async function check(key: CryptoKey, text: string, signature: string) { try { return await crypto.subtle.verify('HMAC', key, unbase64url(signature), encoder.encode(text)); } catch { return false; } }

export const sessionSeconds = (env: Env) => settings(env).sessionSeconds;
export async function signSession(env: Env, expires = Date.now() + sessionSeconds(env) * 1000) {
  return `${expires}.${await sign(await sessionKey(env), String(expires))}`;
}
export async function verifySession(env: Env, token = '') {
  if (!settings(env).adminEnabled) return false;
  const match = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match || Number(match[1]) <= Date.now() || Number(match[1]) > Date.now() + sessionSeconds(env) * 1000) return false;
  return check(await sessionKey(env), match[1], match[2]);
}

/** Viewer identity: a username, or "google:<email>" for Google sign-in. */
export async function signViewer(env: Env, user: string, expires = Date.now() + sessionSeconds(env) * 1000) {
  const payload = `${expires}.${base64url(encoder.encode(user))}`;
  return `${payload}.${await sign(await viewerKey(env), payload)}`;
}
export async function verifyViewer(env: Env, token = ''): Promise<string> {
  const match = /^(\d{13})\.([A-Za-z0-9_-]{1,700})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match || Number(match[1]) <= Date.now() || Number(match[1]) > Date.now() + sessionSeconds(env) * 1000) return '';
  if (!await check(await viewerKey(env), `${match[1]}.${match[2]}`, match[3])) return '';
  let user = ''; try { user = new TextDecoder().decode(unbase64url(match[2])); } catch { return ''; }
  const s = settings(env);
  // A removed account loses access at once, even with an unexpired cookie.
  if (user.startsWith('google:')) return s.googleLogin && emailAllowed(user.slice(7), [...s.googleViewers, ...s.adminEmails]) ? user : '';
  return s.viewers.some(v => v.username === user) ? user : '';
}
export async function checkViewerPassword(env: Env, username: string, password: string) {
  let found = '';
  for (const account of settings(env).viewers) {
    const valid = await Promise.all([safeEqual(username, account.username), safeEqual(password, account.password)]);
    if (valid.every(Boolean)) found = account.username;
  }
  return found;
}

/** Caps password guesses per IP (10 a minute, set in wrangler.jsonc). Call before checking any password. */
export async function throttle(c: Context<AppEnv>) {
  const limiter = c.env.LOGIN_LIMITER;
  if (limiter && !(await limiter.limit({ key: c.req.header('CF-Connecting-IP') || 'unknown' })).success) throw new HTTPException(429, { message: 'Too many password attempts. Wait a minute and try again.' });
}

export const session = createMiddleware<AppEnv>(async (c, next) => {
  // This authority is request-local and never creates a browser session.
  const path = c.req.path;
  const allowed = path.startsWith('/api/uploads/') || (c.req.method === 'GET' && path === '/api/files');
  const authorization = c.req.header('Authorization') || '';
  if (allowed && c.env.API_TOKEN && /^Bearer(?:\s|$)/i.test(authorization)) {
    const match = /^Bearer ([^\s,]+)$/i.exec(authorization);
    if (!match || !await safeEqual(match[1], c.env.API_TOKEN)) throw new HTTPException(401, { message: 'Invalid API token.' });
    c.set('admin', true);
  } else {
    c.set('admin', await verifySession(c.env, getCookie(c, COOKIE)));
  }
  const member = c.get('admin') ? null : await readMember(c.env, getCookie(c, MEMBER_COOKIE));
  c.set('member', member);
  c.set('viewer', member?.username || await verifyViewer(c.env, getCookie(c, VIEWER_COOKIE)));
  await next();
});
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('admin') && !settings(c.env).adminEnabled) throw new HTTPException(503, { message: 'Admin access is not configured.' });
  if (!c.get('admin')) throw new HTTPException(401, { message: 'Sign in as an administrator to continue.' });
  await next();
});
export const requirePermission = (permission: UserPermission) => createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('admin')) return next();
  const member = c.get('member');
  if (member) {
    if (!member.permissions.includes(permission)) throw new HTTPException(403, { message: 'Your account does not have permission for this action.' });
    return next();
  }
  return requireAdmin(c, next);
});
export const sameOrigin = createMiddleware<AppEnv>(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    // CLI Bearer requests normally have neither header and already pass this check.
    // Keep rejecting cross-site browser mutations, even with an Authorization header.
    const origin = c.req.header('Origin');
    if ((origin && origin !== new URL(c.req.url).origin) || c.req.header('Sec-Fetch-Site') === 'cross-site') throw new HTTPException(403, { message: 'Cross-site requests are refused.' });
  }
  await next();
});
export function isPrivateIndex(env: Env) { return settings(env).privateIndex; }
const MEDIA = /^\/(?:api\/)?(?:raw|thumb|export)\/([A-Za-z0-9_-]{1,128})/;
type Kind = 'open' | 'page' | 'api' | 'media' | 'signed';
/** What a request reaches: the app's pages, its API, a file, or a signed download link. */
function classify(c: Context<AppEnv>): Kind {
  const url = new URL(c.req.url), path = url.pathname, read = c.req.method === 'GET' || c.req.method === 'HEAD';
  if (path.startsWith('/api/auth/') || path === '/api/config' || path === '/logout') return 'open';
  if (path === '/download.aspx') return 'signed';
  if (MEDIA.test(path)) return 'media';
  if (path.startsWith('/api/') || path === '/findpath' || (path === '/' && url.searchParams.has('driveid'))) return 'api';
  const command = COMMAND.exec(path);
  if (command) return read && command[2] === 'search' ? 'page' : 'api';
  const drive = DRIVE_PATH.exec(path);
  if (drive) return !read ? 'api' : !drive[2] || drive[2].endsWith('/') || url.searchParams.has('a') ? 'page' : 'media';
  return 'page';
}
export const viewerGate = createMiddleware<AppEnv>(async (c, next) => {
  if (!isPrivateIndex(c.env) || c.get('admin') || c.get('viewer')) return next();
  const kind = classify(c), s = settings(c.env);
  // The app's pages hold no Drive data and must load to show the sign-in page; the API and file links stay gated.
  if (kind === 'open' || kind === 'page') return next();
  // Signed download links stand on their own, unless anonymous downloads are turned off.
  if (kind === 'signed' && s.anonymousLinks) return next();
  if (kind === 'media' && !s.protectLinks) return next();
  // Download managers can still use HTTP Basic authentication on file links.
  // shortcut: Basic auth is not throttled, since segmented downloaders send many requests a minute; add a separate, looser limiter if viewer passwords are weak.
  let user = '', password = '';
  try { const decoded = new TextDecoder().decode(Uint8Array.from(atob((c.req.header('Authorization') || '').replace(/^Basic /i, '')), x => x.charCodeAt(0))); const colon = decoded.indexOf(':'); if (colon >= 0) { user = decoded.slice(0, colon); password = decoded.slice(colon + 1); } } catch { /* Invalid credentials are rejected below. */ }
  if (user && await checkViewerPassword(c.env, user, password)) { c.set('viewer', user); return next(); }
  // The app shows its own sign-in page; only direct file links ask the browser for a password.
  const file = kind === 'media' || kind === 'signed';
  return c.json({ error: 'Viewer sign-in required.', signIn: true }, 401, file ? { 'WWW-Authenticate': 'Basic realm="Rin Index", charset="UTF-8"' } : {});
});
