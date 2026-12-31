import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../types';
import { COOKIE, VIEWER_COOKIE, safeEqual, signSession, signViewer, checkViewerPassword, sessionSeconds, throttle, base64url, unbase64url } from '../middleware/auth';
import { readJson } from '../services/drive-client';
import { MEMBER_COOKIE, loginMember, revokeMember, changePassword } from '../services/managed-users';
import { settings, emailAllowed } from '../settings';
const auth = new Hono<AppEnv>();
const STATE_COOKIE = 'amaterasu_google_state';
const cookie = (maxAge: number) => ({ path: '/', httpOnly: true, secure: true, sameSite: 'Lax' as const, maxAge });
const clear = { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' as const };
const safeReturn = (value: string | undefined) => value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') && value.length < 2000 ? value : '/';

auth.get('/session', c => {
  const s = settings(c.env);
  return c.json({ admin: c.get('admin'), adminEnabled: s.adminEnabled, viewer: c.get('viewer') || null });
});
auth.post('/login', async c => {
  if (!c.env.ADMIN_PASSWORD) throw new HTTPException(503, { message: settings(c.env).adminEnabled ? 'Administrators sign in with Google on this index.' : 'Admin access is not configured. Set ADMIN_PASSWORD in Worker Secrets.' });
  await throttle(c);
  const body = await readJson<{ username?: unknown; password?: unknown }>(c.req.raw);
  const valid = await Promise.all([safeEqual(typeof body.username === 'string' ? body.username : '', c.env.ADMIN_USERNAME || 'admin'), safeEqual(typeof body.password === 'string' ? body.password : '', c.env.ADMIN_PASSWORD)]);
  if (!valid.every(Boolean)) throw new HTTPException(401, { message: 'The username or password is incorrect.' });
  await revokeMember(c.env, getCookie(c, MEMBER_COOKIE));
  if (c.env.USERS_DB) deleteCookie(c, MEMBER_COOKIE, clear);
  setCookie(c, COOKIE, await signSession(c.env), cookie(sessionSeconds(c.env)));
  return c.json({ admin: true });
});
auth.post('/viewer', async c => {
  if (!settings(c.env).viewers.length && !c.env.USERS_DB) throw new HTTPException(503, { message: 'Password sign-in is not set up for this index.' });
  await throttle(c);
  const body = await readJson<{ username?: unknown; password?: unknown }>(c.req.raw);
  const user = await checkViewerPassword(c.env, typeof body.username === 'string' ? body.username : '', typeof body.password === 'string' ? body.password : '');
  const member = !user ? await loginMember(c.env, typeof body.username === 'string' ? body.username : '', typeof body.password === 'string' ? body.password : '', sessionSeconds(c.env)) : null;
  if (!user && !member) throw new HTTPException(401, { message: 'The username or password is incorrect.' });
  if (c.env.USERS_DB) {
    await revokeMember(c.env, getCookie(c, MEMBER_COOKIE));
    deleteCookie(c, COOKIE, clear);
    if (member) {
      deleteCookie(c, VIEWER_COOKIE, clear);
      setCookie(c, MEMBER_COOKIE, member.token, cookie(sessionSeconds(c.env)));
      return c.json({ viewer: member.user.username });
    }
    deleteCookie(c, MEMBER_COOKIE, clear);
  }
  setCookie(c, VIEWER_COOKIE, await signViewer(c.env, user), cookie(sessionSeconds(c.env)));
  return c.json({ viewer: user });
});
auth.post('/logout', async c => {
  await revokeMember(c.env, getCookie(c, MEMBER_COOKIE));
  for (const name of [COOKIE, VIEWER_COOKIE, ...(c.env.USERS_DB ? [MEMBER_COOKIE] : [])]) deleteCookie(c, name, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
  return c.json({ admin: false, viewer: null });
});

auth.post('/password',async c=>{
 const member=c.get('member');if(!member)throw new HTTPException(403,{message:'Only custom users may change passwords here.'});
 await throttle(c);const body=await readJson<{current?:unknown;next?:unknown}>(c.req.raw);
 if(typeof body.current!=='string'||typeof body.next!=='string')throw new HTTPException(400,{message:'Enter both passwords.'});
 await changePassword(c.env,member.id,body.current,body.next);deleteCookie(c,MEMBER_COOKIE,clear);return c.json({ok:true});
});
// Google sign-in (OpenID Connect authorization code flow).
const callbackUrl = (url: string) => new URL('/api/auth/google/callback', url).href;
auth.get('/google', async c => {
  const s = settings(c.env);
  if (!s.googleLogin || !s.loginClientId) throw new HTTPException(404, { message: 'Google sign-in is not enabled.' });
  const state = base64url(crypto.getRandomValues(new Uint8Array(18)));
  const to = safeReturn(c.req.query('to'));
  setCookie(c, STATE_COOKIE, `${state}.${base64url(new TextEncoder().encode(to))}`, cookie(600));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: s.loginClientId, redirect_uri: callbackUrl(c.req.url), response_type: 'code', scope: 'openid email', state, prompt: 'select_account' }).toString();
  return c.redirect(url.href, 302);
});
auth.get('/google/callback', async c => {
  const s = settings(c.env);
  const fail = (reason: string) => { deleteCookie(c, STATE_COOKIE, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }); return c.redirect('/login?error=' + encodeURIComponent(reason), 302); };
  if (!s.googleLogin || !s.loginClientId) return fail('Google sign-in is not enabled.');
  const [state, encodedTo] = (getCookie(c, STATE_COOKIE) || '').split('.');
  if (!state || !await safeEqual(state, c.req.query('state') || '')) return fail('Your sign-in expired. Try again.');
  if (c.req.query('error') || !c.req.query('code')) return fail('Google sign-in was cancelled.');
  let to = '/'; try { to = safeReturn(new TextDecoder().decode(unbase64url(encodedTo || ''))); } catch { /* Default to the index. */ }
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(15_000), body: new URLSearchParams({
    grant_type: 'authorization_code', code: c.req.query('code')!, client_id: s.loginClientId, client_secret: s.loginClientSecret, redirect_uri: callbackUrl(c.req.url) }) });
  if (!response.ok) return fail('Google did not accept this sign-in. Check the sign-in client settings.');
  // The ID token came straight from Google over TLS, so its claims can be read without a separate signature check (OIDC Core 3.1.3.7).
  let claims: { aud?: string; email?: string; email_verified?: boolean; iss?: string };
  try { claims = JSON.parse(new TextDecoder().decode(unbase64url(((await response.json()) as { id_token: string }).id_token.split('.')[1]))); } catch { return fail('Google returned an unreadable sign-in.'); }
  if (claims.aud !== s.loginClientId || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss || '') || !claims.email || claims.email_verified !== true) return fail('Google could not confirm this account’s email address.');
  const admin = emailAllowed(claims.email, s.adminEmails), viewer = admin || emailAllowed(claims.email, s.googleViewers);
  if (!viewer) return fail(`${claims.email} does not have access to this index.`);
  deleteCookie(c, STATE_COOKIE, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
  if (c.env.USERS_DB) {
    await revokeMember(c.env, getCookie(c, MEMBER_COOKIE));
    deleteCookie(c, MEMBER_COOKIE, clear);
    if (!admin) deleteCookie(c, COOKIE, clear);
  }
  setCookie(c, VIEWER_COOKIE, await signViewer(c.env, 'google:' + claims.email.toLowerCase()), cookie(sessionSeconds(c.env)));
  if (admin) setCookie(c, COOKIE, await signSession(c.env), cookie(sessionSeconds(c.env)));
  return c.redirect(to, 302);
});
export default auth;
