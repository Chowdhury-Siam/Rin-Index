import type { Access } from './google';
import { driveIdFrom, parseServiceAccount } from './google';

export type StepId = 'google' | 'drives' | 'appearance' | 'access' | 'downloads' | 'deploy';
export interface DriveRow { key: number; name: string; input: string; checked: string }
export interface UserRow { key: number; username: string; password: string }
let nextKey = 1;
export const newDrive = (name = '', input = ''): DriveRow => ({ key: nextKey++, name, input, checked: '' });
export const newUser = (username = '', password = ''): UserRow => ({ key: nextKey++, username, password });

// Secrets live only in memory: closing or reloading the tab clears them.
export const form = $state({
  auth: 'oauth' as 'oauth' | 'service',
  clientId: '', clientSecret: '', refreshToken: '', serviceJson: '', access: 'readonly' as Access,
  account: '', granted: '' as Access | '', verifiedFor: '',
  drives: [newDrive('My Drive', 'root')] as DriveRow[], topLabel: 'All drives', searchAll: false,
  siteName: 'Rin Index', theme: 'dark' as 'dark' | 'light' | 'system',
  showSizes: true, showModified: true, showQuota: true, renderReadme: true, renderHead: true,
  footerText: '', footerLink: '', contactLink: '', credit: true, hideFooter: false,
  adminUser: 'admin', adminPass: '',
  private: false, users: [newUser('viewer', '')] as UserRow[], sessionDays: '0',
  googleLogin: false, googleUsers: '', adminEmails: '', workerUrl: '', loginClientId: '', loginClientSecret: '',
  protectLinks: false, videoDownload: true, audioDownload: true, downloadOrigin: '', debug: false,
  // Google Drive Index options (defaults match the index's).
  folderPasswords: false, pageSize: 100 as number | string, searchPageSize: 100 as number | string, linkDays: 7 as number | string, linkIpLock: false, anonymousLinks: true,
  corsDownloads: false, directLinkProtection: false, blockedRegions: '', blockedAsns: '',
  embed: true
});

export const ui = $state({
  downloaded: false,
  scheme: (document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark') as 'light' | 'dark',
  toasts: [] as { id: number; text: string; tone: 'success' | 'info' }[]
});

let toastId = 0;
export function toast(text: string, tone: 'success' | 'info' = 'success') {
  const id = ++toastId;
  ui.toasts = [...ui.toasts, { id, text, tone }];
  setTimeout(() => { ui.toasts = ui.toasts.filter(t => t.id !== id); }, 3200);
}

export function toggleTheme() {
  ui.scheme = ui.scheme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.scheme = ui.scheme;
  try { localStorage.setItem('amaterasu-generator-scheme', ui.scheme); } catch { /* Theme still works without storage. */ }
}

export const credentialKey = () => form.auth === 'service' ? 'sa\0' + form.serviceJson.trim() : [form.clientId.trim(), form.clientSecret.trim(), form.refreshToken.trim()].join('\0');
export const verified = () => !!form.account && form.verifiedFor === credentialKey();
export const serviceEmail = () => { try { return parseServiceAccount(form.serviceJson).client_email; } catch { return ''; } };
export const loginClient = () => form.auth === 'oauth' ? { id: form.clientId.trim(), secret: form.clientSecret.trim() } : { id: form.loginClientId.trim(), secret: form.loginClientSecret.trim() };
const origin = (value: string) => { const text = value.trim(); if (!text) return ''; try { const url = new URL(/^https?:\/\//.test(text) ? text : 'https://' + text); return url.protocol === 'https:' && url.hostname.includes('.') ? url.origin : 'invalid'; } catch { return 'invalid'; } };
export const workerOrigin = () => { const value = origin(form.workerUrl); return value === 'invalid' ? '' : value; };
export const downloadOrigin = () => origin(form.downloadOrigin);
export const emailList = (text: string) => text.split(/[\s,;]+/).map(v => v.trim().toLowerCase()).filter(Boolean);
const emailRule = (rule: string) => rule === '*' || /^@[^@\s]+\.[^@\s]+$/.test(rule) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rule);

/** Why a section is not complete yet, or '' when it is. */
export function blocker(step: StepId): string {
  if (step === 'google') {
    if (form.auth === 'service') {
      if (!form.serviceJson.trim()) return 'Add your service account key.';
      try { parseServiceAccount(form.serviceJson); } catch (error) { return (error as Error).message; }
      return '';
    }
    if (!form.clientId.trim() || !form.clientSecret.trim()) return 'Enter your client ID and client secret.';
    if (!form.refreshToken.trim()) return form.embed ? 'Sign in with Google, or paste a refresh token.' : '';
    return '';
  }
  if (step === 'drives') {
    if (!form.drives.length) return 'Add at least one drive or folder.';
    const names = new Set<string>();
    for (const [i, row] of form.drives.entries()) {
      try { driveIdFrom(row.input); } catch (error) { return `Drive ${i + 1}: ${(error as Error).message}`; }
      const name = row.name.trim();
      if (form.drives.length > 1) {
        if (!name) return `Drive ${i + 1}: give it a name.`;
        if (/[\\/]/.test(name)) return `Drive ${i + 1}: names can’t contain slashes.`;
        if (names.has(name.toLowerCase())) return `Two drives are called “${name}”. Give each a different name.`;
        names.add(name.toLowerCase());
      }
    }
    return '';
  }
  if (step === 'appearance') {
    for (const [label, value] of [['Footer link', form.footerLink], ['Contact link', form.contactLink]] as const) {
      if (value.trim() && !/^https?:\/\/\S+\.\S+/.test(value.trim()) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim())) return `${label}: use a full web address (https://…) or an email address.`;
    }
    return '';
  }
  if (step === 'access') {
    // A pasted Worker has no sign-in rate limit, so short passwords can be guessed.
    if (form.adminPass && form.adminPass.length < 12) return 'Use at least 12 characters for the admin password, or choose Generate.';
    if (form.private) {
      const accounts = form.users.filter(u => u.username.trim() || u.password);
      if (accounts.some(u => !u.username.trim() || !u.password)) return 'Every visitor account needs a username and a password.';
      if (accounts.some(u => u.password.length < 12)) return 'Use at least 12 characters for each visitor password.';
      if (new Set(accounts.map(u => u.username.trim())).size !== accounts.length) return 'Two visitor accounts share a username.';
      if (!accounts.length && !(form.googleLogin && emailList(form.googleUsers).length)) return 'Add a visitor account or allow Google sign-in, so someone can open the private index.';
    }
    if (form.googleLogin) {
      const rules = [...(form.private ? emailList(form.googleUsers) : []), ...emailList(form.adminEmails)];
      if (!rules.length) return form.private ? 'List the Google accounts or domains allowed to sign in.' : 'List at least one administrator Google account.';
      const bad = rules.find(r => !emailRule(r)); if (bad) return `“${bad}” is not an email address or @domain.`;
      if (!loginClient().id || !loginClient().secret) return 'Google sign-in needs an OAuth client ID and secret.';
    }
    return '';
  }
  if (step === 'downloads') {
    if (downloadOrigin() === 'invalid') return 'The download domain must be an https:// address.';
    for (const [label, value, min, max] of [['Items per page', form.pageSize, 10, 1000], ['Search results per page', form.searchPageSize, 10, 1000], ['Link lifetime', form.linkDays, 1, 365]] as const) {
      const n = Number(value); if (!Number.isInteger(n) || n < min || n > max) return `${label} must be a whole number from ${min} to ${max}.`;
    }
    const regions = emailList(form.blockedRegions); if (regions.some(r => !/^[a-z]{2}$/.test(r))) return 'Blocked countries must be two-letter codes such as CN or RU.';
    const asns = emailList(form.blockedAsns); if (asns.some(a => !/^\d{1,10}$/.test(a))) return 'Blocked networks must be ASN numbers such as 13335.';
    return '';
  }
  return blocker('google') || blocker('drives') || blocker('appearance') || blocker('access') || blocker('downloads');
}
