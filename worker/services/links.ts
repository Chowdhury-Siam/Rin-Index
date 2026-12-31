import type { Context } from 'hono';
import type { AppEnv, Env } from '../types';
import { settings } from '../settings';
import { tokenKey } from './oauth';

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');

// ── Signed download links (/download.aspx) ───────────────────────────────────
async function linkKey(env: Env) {
  const material = ['amaterasu-download', tokenKey(env), env.DRIVES || env.DRIVE_ID || 'root', JSON.stringify(settings(env).viewers)].join('\0');
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', encoder.encode(material)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const clientIp = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') || '';
/** A `/download.aspx` link like Google Drive Index's: file ID, expiry (ms) and an HMAC, optionally bound to the visitor's IP. */
export async function downloadLink(c: Context<AppEnv>, id: string) {
  const s = settings(c.env);
  // Rounded to the hour so the same file keeps the same link for a while (friendlier to caches and download managers).
  const expiry = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + s.linkDays * 86_400_000;
  const message = `${id}|${expiry}` + (s.linkIpLock ? `|${clientIp(c)}` : '');
  const mac = hex(await crypto.subtle.sign('HMAC', await linkKey(c.env), encoder.encode(message)));
  return `/download.aspx?file=${encodeURIComponent(id)}&expiry=${expiry}&mac=${mac}`;
}
export async function verifyDownload(c: Context<AppEnv>, id: string, expiry: string, mac: string) {
  const s = settings(c.env);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || !/^\d{13}$/.test(expiry) || !/^[0-9a-f]{64}$/.test(mac)) return 'invalid';
  if (Number(expiry) <= Date.now()) return 'expired';
  if (Number(expiry) > Date.now() + (s.linkDays + 1) * 86_400_000) return 'invalid';
  const message = `${id}|${expiry}` + (s.linkIpLock ? `|${clientIp(c)}` : '');
  const bytes = Uint8Array.from(mac.match(/../g)!.map(h => parseInt(h, 16)));
  return await crypto.subtle.verify('HMAC', await linkKey(c.env), bytes, encoder.encode(message)) ? 'ok' : 'invalid';
}

