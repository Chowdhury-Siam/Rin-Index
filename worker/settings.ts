// One place that turns Worker variables into typed settings. Every option is optional,
// so existing deployments keep their current behaviour.
import type { Env } from './types';

export interface DriveRoot { id: string; name: string }
export interface ViewerAccount { username: string; password: string }
export const ACCENTS: Record<string, { hue: number; tint: number }> = {
  neutral: { hue: 0, tint: 0 }, blue: { hue: 250, tint: 0.012 }, violet: { hue: 295, tint: 0.012 },
  rose: { hue: 10, tint: 0.012 }, amber: { hue: 70, tint: 0.012 }, green: { hue: 150, tint: 0.012 }, teal: { hue: 195, tint: 0.012 }
};
const flag = (value: string | undefined, fallback: boolean) => value === undefined || value === '' ? fallback : value === 'true' || value === '1';
const list = (value: string | undefined) => (value || '').split(/[\s,;]+/).map(v => v.trim().toLowerCase()).filter(Boolean);
function json<T>(value: string | undefined, fallback: T): T { if (!value) return fallback; try { return JSON.parse(value) as T; } catch { return fallback; } }

const clamp = (value: string | undefined, fallback: number, min: number, max: number) => { const n = Math.round(Number(value)); return value && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
// Cheap to build, and always reflects the current variables.
export function settings(env: Env) { return build(env); }

function build(env: Env) {
  const configured = json<unknown>(env.DRIVES, null);
  const drives: DriveRoot[] = Array.isArray(configured)
    ? configured.filter((d): d is DriveRoot => !!d && typeof d.id === 'string' && typeof d.name === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(d.id) && !!d.name.trim())
      .map(d => ({ id: d.id, name: d.name.trim().replace(/[\\/]/g, '-') })).slice(0, 25)
    : [];
  if (!drives.length) drives.push({ id: env.DRIVE_ID || 'root', name: env.ROOT_LABEL || 'My Drive' });
  const accounts = json<unknown>(env.INDEX_USERS, null);
  const viewers: ViewerAccount[] = Array.isArray(accounts)
    ? accounts.filter((a): a is ViewerAccount => !!a && typeof a.username === 'string' && typeof a.password === 'string' && !!a.username && !!a.password).slice(0, 200)
    : [];
  if (env.INDEX_PASSWORD) viewers.push({ username: env.INDEX_USERNAME || 'viewer', password: env.INDEX_PASSWORD });
  const googleViewers = list(env.GOOGLE_LOGIN_USERS), adminEmails = list(env.ADMIN_EMAILS);
  const googleLogin = flag(env.GOOGLE_LOGIN, false) && (googleViewers.length > 0 || adminEmails.length > 0);
  const days = Number(env.SESSION_DAYS);
  const accent = ACCENTS[(env.THEME_ACCENT || '').toLowerCase()] || ACCENTS.neutral;
  const origin = (() => { try { const url = new URL(env.DOWNLOAD_ORIGIN || ''); return url.protocol === 'https:' ? url.origin : ''; } catch { return ''; } })();
  return {
    drives, multiDrive: drives.length > 1,
    searchAll: flag(env.SEARCH_ALL_DRIVES, false),
    viewers, googleViewers, adminEmails, googleLogin,
    loginClientId: env.LOGIN_CLIENT_ID || env.GOOGLE_CLIENT_ID || '', loginClientSecret: env.LOGIN_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET || '',
    privateIndex: env.INDEX_PUBLIC === 'false' || (env.INDEX_PUBLIC !== 'true' && (viewers.length > 0 || (googleLogin && googleViewers.length > 0))),
    adminEnabled: !!env.ADMIN_PASSWORD || (googleLogin && adminEmails.length > 0),
    sessionSeconds: Number.isFinite(days) && days > 0 ? Math.min(Math.round(days * 86400), 90 * 86400) : 8 * 3600,
    protectLinks: env.PROTECT_FILE_LINK === 'true',
    downloadOrigin: origin,
    // Google Drive Index compatible options.
    pageSize: clamp(env.FILES_PAGE_SIZE, 100, 10, 1000), searchPageSize: clamp(env.SEARCH_PAGE_SIZE, 100, 10, 1000),
    linkDays: clamp(env.LINK_EXPIRY_DAYS, 7, 1, 365), linkIpLock: flag(env.LINK_IP_LOCK, false),
    anonymousLinks: !flag(env.DISABLE_ANONYMOUS_DOWNLOAD, false), corsDownloads: flag(env.CORS_DOWNLOADS, false),
    directLinkProtection: flag(env.DIRECT_LINK_PROTECTION, false), folderPasswords: flag(env.FOLDER_PASSWORDS, false),
    blockedRegions: list(env.BLOCKED_REGIONS).map(r => r.toUpperCase()), blockedAsns: list(env.BLOCKED_ASNS).map(Number).filter(Number.isFinite),
    display: {
      theme: (['dark', 'light', 'system'].includes(env.DEFAULT_THEME || '') ? env.DEFAULT_THEME : 'dark') as 'dark' | 'light' | 'system',
      accent, accentName: Object.keys(ACCENTS).find(k => ACCENTS[k] === accent) || 'neutral',
      showSizes: flag(env.SHOW_FILE_SIZE, true), showModified: flag(env.SHOW_MODIFIED, true), showQuota: flag(env.SHOW_QUOTA, true),
      renderReadme: flag(env.RENDER_README, true), renderHead: flag(env.RENDER_HEAD_MD, true),
      videoDownload: !flag(env.DISABLE_VIDEO_DOWNLOAD, false), audioDownload: !flag(env.DISABLE_AUDIO_DOWNLOAD, false)
    },
    footer: {
      hidden: flag(env.HIDE_FOOTER, false), text: (env.FOOTER_TEXT || '').slice(0, 200), link: safeLink(env.FOOTER_LINK),
      contact: safeLink(env.CONTACT_LINK), credit: flag(env.SHOW_CREDIT, true)
    },
    debug: flag(env.DEBUG, false)
  };
}

/** Only http(s) and mailto links reach the page. */
export function safeLink(value: string | undefined) {
  if (!value) return '';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return 'mailto:' + value;
  try { const url = new URL(value); return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}

/** An email or "@domain" list entry, or "*" for any verified Google account. */
export function emailAllowed(email: string, allowed: string[]) {
  const value = email.toLowerCase();
  return allowed.some(rule => rule === '*' || rule === value || (rule.startsWith('@') && value.endsWith(rule)));
}
