import type { Env } from '../types';
import { HTTPException } from 'hono/http-exception';
interface Token { accessToken: string; expires: number; readOnly: boolean }
interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }
const tokens = new Map<string, Promise<Token>>();
const DRIVE = 'https://www.googleapis.com/auth/drive', READONLY = 'https://www.googleapis.com/auth/drive.readonly';
export function tokenKey(env: Env) { return [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REFRESH_TOKEN, env.GOOGLE_SERVICE_ACCOUNT, env.DRIVE_SCOPE].join('\0'); }

export function serviceAccount(env: Env): ServiceAccount | null {
  if (!env.GOOGLE_SERVICE_ACCOUNT) return null;
  try {
    const key = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) as ServiceAccount;
    if (typeof key.client_email !== 'string' || typeof key.private_key !== 'string' || !key.private_key.includes('PRIVATE KEY')) throw new Error();
    return key;
  } catch { throw new HTTPException(503, { message: 'GOOGLE_SERVICE_ACCOUNT is not a valid service account JSON key.' }); }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const b64urlText = (text: string) => b64url(new TextEncoder().encode(text));

/** Signs a service-account JWT assertion (RS256) with Web Crypto. */
export async function assertion(account: ServiceAccount, scope: string, now = Math.floor(Date.now() / 1000)) {
  const pem = account.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64urlText(JSON.stringify({ iss: account.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  return unsigned + '.' + b64url(signature);
}

export async function oauth(env: Env, subrequest: () => void): Promise<Token> {
  const account = serviceAccount(env);
  if (!account && (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN)) {
    throw new HTTPException(503, { message: 'Drive is not configured. Set the Google OAuth Worker Secrets or a service account key.' });
  }
  const key = tokenKey(env);
  const cached = tokens.get(key);
  if (cached) { const token = await cached; if (token.expires > Date.now()) return token; tokens.delete(key); }
  const pending = (async () => {
    subrequest();
    let body: URLSearchParams;
    try {
      body = account
        ? new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assertion(account, env.DRIVE_SCOPE === 'drive' ? DRIVE : READONLY) })
        : new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' });
    } catch { throw new HTTPException(503, { message: 'The service account private key could not be read.' }); }
    const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new HTTPException(502, { message: account ? 'Google rejected the service account key.' : 'Google rejected the token refresh. Check the OAuth Worker Secrets.' });
    const data = await response.json() as { access_token?: string; expires_in: number; scope?: string };
    if (!data.access_token) throw new HTTPException(502, { message: 'Google returned no access token.' });
    const scopes = data.scope?.split(' ');
    return { accessToken: data.access_token, expires: Date.now() + Math.max(0, data.expires_in - 60) * 1000,
      readOnly: env.DRIVE_SCOPE !== 'drive' || (!account && scopes !== undefined && !scopes.includes(DRIVE)) };
  })();
  if (tokens.size >= 8) tokens.clear();
  tokens.set(key, pending);
  try { return await pending; } catch (error) { tokens.delete(key); throw error; }
}
