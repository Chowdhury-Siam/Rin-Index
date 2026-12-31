// Google OAuth and Drive calls, made directly from the browser. Nothing goes to any other server.
export const SCOPES = { readonly: 'https://www.googleapis.com/auth/drive.readonly', drive: 'https://www.googleapis.com/auth/drive' } as const;
export type Access = keyof typeof SCOPES;
export const redirectUri = () => location.origin + '/oauth/callback.html';

interface TokenResponse { access_token: string; refresh_token?: string; scope?: string; error?: string; error_description?: string }
interface Pending { verifier: string; state: string }

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomSecret = (length = 18) => b64url(crypto.getRandomValues(new Uint8Array(length)));

const hints: Record<string, string> = {
  invalid_grant: 'Google did not accept this sign-in or refresh token. Sign in with Google again.',
  invalid_client: 'Google did not accept the client ID or client secret.',
  redirect_uri_mismatch: 'Add the redirect URI shown in the setup guide to your OAuth client.',
  unauthorized_client: 'This OAuth client is not allowed to use this sign-in flow. Use a Web application client.'
};

async function token(params: Record<string, string>): Promise<TokenResponse> {
  let response: Response;
  try { response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(params) }); }
  catch { throw new Error('Could not reach Google. Check your connection and try again.'); }
  const data = await response.json().catch(() => ({})) as TokenResponse;
  if (!response.ok) throw new Error(hints[data.error || ''] || data.error_description || 'Google returned HTTP ' + response.status + '.');
  return data;
}

/** Opens Google sign-in in a popup and resolves with a refresh token. */
export async function signIn(clientId: string, clientSecret: string, access: Access, signal?: AbortSignal): Promise<TokenResponse & { refresh_token: string }> {
  const pending: Pending = { verifier: randomSecret(48), state: randomSecret(16) };
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES[access],
    access_type: 'offline', prompt: 'consent', state: pending.state, code_challenge: challenge, code_challenge_method: 'S256'
  }).toString();
  const popup = window.open(url, 'amaterasu-google', 'popup,width=520,height=700');
  if (!popup) throw new Error('Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
  const result = await new Promise<{ code: string | null; state: string | null; error: string | null }>((resolve, reject) => {
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel('amaterasu-generator-oauth') : null;
    const finish = (value: { code: string | null; state: string | null; error: string | null } | null, error?: Error) => {
      channel?.close(); window.removeEventListener('storage', storage); clearInterval(watch);
      if (error) reject(error); else resolve(value!);
    };
    const accept = (value: { code: string | null; state: string | null; error: string | null }) => { if (value?.state === pending.state) finish(value); };
    const storage = (event: StorageEvent) => { if (event.key === 'amaterasu-generator-oauth' && event.newValue) accept(JSON.parse(event.newValue)); };
    if (channel) channel.onmessage = event => accept(event.data);
    window.addEventListener('storage', storage);
    signal?.addEventListener('abort', () => { try { popup.close(); } catch { /* Already isolated. */ } finish(null, new Error('Sign-in cancelled.')); }, { once: true });
    // popup.closed is unreliable once Google isolates the window, so this is only a long safety net.
    const started = Date.now();
    const watch = setInterval(() => { if (Date.now() - started > 10 * 60_000) finish(null, new Error('Sign-in timed out. Try again.')); }, 5_000);
  });
  if (result.error) throw new Error(result.error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google reported: ' + result.error);
  if (!result.code) throw new Error('Google returned no authorization code. Try again.');
  const data = await token({ grant_type: 'authorization_code', code: result.code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri(), code_verifier: pending.verifier });
  if (!data.refresh_token) throw new Error('Google returned no refresh token. Remove this app at myaccount.google.com/permissions, then sign in again.');
  return data as TokenResponse & { refresh_token: string };
}

export const accessToken = (clientId: string, clientSecret: string, refreshToken: string) =>
  token({ grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken });

export const grantedAccess = (data: TokenResponse): Access => (data.scope || '').split(' ').includes(SCOPES.drive) ? 'drive' : 'readonly';

async function drive<T>(path: string, data: TokenResponse): Promise<T> {
  const response = await fetch('https://www.googleapis.com/drive/v3/' + path, { headers: { Authorization: 'Bearer ' + data.access_token } });
  const json = await response.json().catch(() => ({})) as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(json.error?.message || 'Google Drive returned HTTP ' + response.status + '.');
  return json;
}

export const account = (data: TokenResponse) => drive<{ user: { emailAddress: string; displayName?: string } }>('about?fields=user(emailAddress,displayName)', data).then(r => r.user);
export const sharedDrives = (data: TokenResponse) => drive<{ drives?: { id: string; name: string }[] }>('drives?pageSize=100&fields=drives(id,name)', data).then(r => r.drives || []);
export const folder = (id: string, data: TokenResponse) => drive<{ id: string; name: string; mimeType: string }>(`files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,name,mimeType`, data);

/** Accepts "root", a Drive folder or shared drive link, or a bare ID. */
export function driveIdFrom(input: string): string {
  const text = input.trim();
  if (!text || text === 'root') return 'root';
  const match = text.match(/\/folders\/([\w-]+)/) || text.match(/[?&]id=([\w-]+)/);
  const id = match ? match[1] : text;
  if (!/^[\w-]{10,}$/.test(id)) throw new Error('Use “root”, a Google Drive folder link, or a folder or shared drive ID.');
  return id;
}

export interface ServiceAccountKey { client_email: string; private_key: string }
/** Reads a service account JSON key and explains what is wrong with it in plain words. */
export function parseServiceAccount(text: string): ServiceAccountKey {
  let key: Partial<ServiceAccountKey> & { type?: string };
  try { key = JSON.parse(text); } catch { throw new Error('That isn’t valid JSON. Paste the whole key file, including the { and }.'); }
  if (key.type && key.type !== 'service_account') throw new Error('This JSON is not a service account key. Create a key under IAM & Admin → Service Accounts → Keys.');
  if (typeof key.client_email !== 'string' || typeof key.private_key !== 'string' || !key.private_key.includes('PRIVATE KEY')) throw new Error('The key is missing client_email or private_key. Download a new JSON key.');
  return key as ServiceAccountKey;
}

/** Gets an access token for a service account by signing its JWT in the browser. */
export async function serviceToken(text: string, access: Access): Promise<TokenResponse> {
  const key = parseServiceAccount(text);
  const der = Uint8Array.from(atob(key.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
  let signer: CryptoKey;
  try { signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']); }
  catch { throw new Error('The private key in this JSON could not be read. Download a new key.'); }
  const now = Math.floor(Date.now() / 1000), text64 = (value: object) => b64url(new TextEncoder().encode(JSON.stringify(value)));
  const unsigned = text64({ alg: 'RS256', typ: 'JWT' }) + '.' + text64({ iss: key.client_email, scope: SCOPES[access], aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(unsigned)));
  const data = await token({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(signature) });
  return { ...data, scope: SCOPES[access] };
}

// Manual sign-in (the method other generators use): Google redirects to http://localhost, which fails to load,
// and the person pastes that address back. Nothing about it depends on the generator's own domain.
export const LOCALHOST = 'http://localhost';
let manual: (Pending & { clientId: string }) | null = null;
export async function manualSignInUrl(clientId: string, access: Access) {
  manual = { verifier: randomSecret(48), state: randomSecret(16), clientId };
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(manual.verifier))));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: LOCALHOST, response_type: 'code', scope: SCOPES[access],
    access_type: 'offline', prompt: 'consent', state: manual.state, code_challenge: challenge, code_challenge_method: 'S256'
  }).toString();
  return url.href;
}
export async function manualSignInFinish(pasted: string, clientId: string, clientSecret: string): Promise<TokenResponse & { refresh_token: string }> {
  let code = pasted.trim(), state: string | null = null;
  try { const params = new URL(code).searchParams; if (params.get('error')) throw new Error(params.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google reported: ' + params.get('error')); code = params.get('code') || ''; state = params.get('state'); }
  catch (error) { if (error instanceof Error && /Google/.test(error.message)) throw error; }
  if (!code) throw new Error('That address has no code in it. Copy the whole address from the page that failed to load.');
  if (!manual || manual.clientId !== clientId) throw new Error('Open Google sign-in again from this page, then paste the new address.');
  if (state && state !== manual.state) throw new Error('That address is from an older sign-in. Open Google sign-in again.');
  const data = await token({ grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: LOCALHOST, code_verifier: manual.verifier });
  if (!data.refresh_token) throw new Error('Google returned no refresh token. Remove this app at myaccount.google.com/permissions, then sign in again.');
  manual = null;
  return data as TokenResponse & { refresh_token: string };
}
