// Google Drive Index folder passwords: a folder that holds a `.password` file asks for that password.
// Unlike the original, the password also covers subfolders and files inside, direct links included,
// and the `.password` file itself can never be listed or downloaded.
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getCookie, setCookie } from 'hono/cookie';
import type { AppEnv, Env } from '../types';
import type { DriveClient } from './drive-client';
import { FOLDER_MIME, type DriveFile } from '../../shared/types';
import { quote } from './drive-client';
import { settings } from '../settings';
import { scope } from './workspace';
import { tokenKey } from './oauth';
import { base64url, safeEqual, throttle } from '../middleware/auth';

const encoder = new TextEncoder();
export const passwordCookie = (folderId: string) => 'amaterasu_fp_' + folderId;

/** The nearest folder in `chain` (root first) that holds a `.password` file, with its password. One Drive query, cached. */
export async function protectingFolder(client: DriveClient, chain: string[]): Promise<{ folderId: string; password: string } | null> {
  if (!settings(client.env).folderPasswords || !chain.length) return null;
  const ids = chain.slice(-32);
  return client.cache.remember('pw:' + ids.join(','), async () => {
    const found = await client.json<{ files: { id: string; parents?: string[] }[] }>('/files', {
      q: `name = '.password' and trashed = false and (${ids.map(id => `'${quote(id)}' in parents`).join(' or ')})`,
      fields: 'files(id,parents)', pageSize: '50', includeItemsFromAllDrives: 'true', corpora: 'allDrives'
    });
    for (const folderId of [...ids].reverse()) {
      const file = found.files.find(f => f.parents?.includes(folderId));
      if (!file) continue;
      const response = await client.request(`/files/${file.id}`, { alt: 'media' });
      if (!response.ok) { await response.body?.cancel(); throw new HTTPException(502, { message: 'This folder’s password could not be read. Try again.' }); }
      // As in Google Drive Index, the first line is the password.
      return { folderId, password: (await response.text()).split(/\r?\n/)[0] };
    }
    return null;
  });
}

/** Every `.password` folder in this drive, with the folders beneath it. One cached walk shared by all visitors. */
async function lockedTrees(client: DriveClient): Promise<Record<string, string[]>> {
  return client.cache.remember('locks', async () => {
    const root = await client.root();
    const found = await client.json<{ files: { parents?: string[] }[]; nextPageToken?: string }>('/files', {
      q: "name = '.password' and trashed = false", fields: 'nextPageToken,files(parents)', pageSize: '100', includeItemsFromAllDrives: 'true',
      ...(root.driveId ? { corpora: 'drive', driveId: root.driveId } : { corpora: 'user' })
    });
    // Fail closed: an incomplete map would let search show files from a locked folder.
    const tooBig = () => new HTTPException(422, { message: 'This index has too many password-protected folders to search across. Open a folder and search there.' });
    if (found.nextPageToken) throw tooBig();
    const trees: Record<string, string[]> = {};
    for (const lock of new Set(found.files.flatMap(f => f.parents || []))) {
      const folders = [lock];
      for (let offset = 0; offset < folders.length;) {
        const batch = folders.slice(offset, offset + 50); offset += batch.length; let token = '';
        do {
          if (folders.length >= 500 || client.remaining() <= 4) throw tooBig();
          const page = await client.list(batch, `mimeType = '${FOLDER_MIME}'`, token, 'name', 1000);
          for (const sub of page.files) if (!folders.includes(sub.id)) folders.push(sub.id);
          token = page.nextPageToken || '';
        } while (token);
      }
      trees[lock] = folders;
    }
    return trees;
  });
}

/**
 * Drops search results that sit inside a password-protected folder. `verified` is the breadcrumb chain the
 * visitor already passed `requireFolderAccess` for; locks on that chain stay open, every other lock hides its tree.
 */
export async function hideLocked(c: Context<AppEnv>, client: DriveClient, files: DriveFile[], verified: string[] = []) {
  if(c.get('member')?.policy?.restrictRead){const allowed:DriveFile[]=[];for(const f of files){try{const a=await client.contained(f.id);scope(c,client,[...a.ancestors,...(f.mimeType===FOLDER_MIME?[f.id]:[])]);allowed.push(f);}catch{/* fail closed */}}files=allowed;}
  if (c.get('admin') || !settings(c.env).folderPasswords || !files.length) return files;
  const hidden = new Set(Object.entries(await lockedTrees(client)).filter(([lock]) => !verified.includes(lock)).flatMap(([, tree]) => tree));
  return files.filter(file => !file.parents?.some(parent => hidden.has(parent)));
}

async function proof(env: Env, folderId: string, password: string) {
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', encoder.encode(['amaterasu-folder', tokenKey(env)].join('\0'))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(folderId + '\0' + password))));
}

/** Throws 401 unless this visitor unlocked the nearest protected folder (admins always pass). */
export async function requireFolderAccess(c: Context<AppEnv>, client: DriveClient, chain: string[]) {
  if (c.get('admin')) return;
  scope(c,client,chain);
  const lock = await protectingFolder(client, chain);
  if (!lock) return;
  // The proof changes when the password changes, so old unlocks stop working at once.
  if (await safeEqual(getCookie(c, passwordCookie(lock.folderId)) || '', await proof(c.env, lock.folderId, lock.password))) return;
  throw new HTTPException(401, { message: 'This folder is password protected.', cause: { passwordRequired: true } });
}

/** Checks a folder password and remembers the unlock in an HttpOnly cookie. */
export async function unlockFolder(c: Context<AppEnv>, client: DriveClient, chain: string[], password: string) {
  scope(c,client,chain);
  const lock = await protectingFolder(client, chain);
  if (!lock) return false;
  await throttle(c);
  if (!await safeEqual(password, lock.password)) throw new HTTPException(401, { message: 'That password is not correct.', cause: { passwordRequired: true } });
  setCookie(c, passwordCookie(lock.folderId), await proof(c.env, lock.folderId, lock.password), { path: '/', httpOnly: true, secure: true, sameSite: 'Lax', maxAge: settings(c.env).sessionSeconds });
  return true;
}
