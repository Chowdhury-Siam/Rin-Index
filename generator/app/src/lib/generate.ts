import { form, emailList, loginClient, downloadOrigin } from './state.svelte';
import { driveIdFrom } from './google';
import { configSource } from '../../../src/config-source';

const MARKER = '/*@@AMATERASU_CONFIG@@*/';
let template: Promise<string> | null = null;

function loadTemplate() {
  template ??= fetch('/worker.template.js', { cache: 'no-cache' }).then(async response => {
    if (!response.ok) throw new Error('The Worker template could not be loaded (HTTP ' + response.status + ').');
    const text = await response.text();
    if (text.split(MARKER + '{}').length !== 2) throw new Error('The Worker template is damaged. Rebuild the generator.');
    return text;
  }).catch(error => { template = null; throw error; });
  return template;
}

/** Settings split into plain values and secrets. Defaults are left out to keep the file small. */
export function settings() {
  const values: Record<string, string> = { SITE_NAME: form.siteName.trim() || 'Rin Index', DRIVE_SCOPE: form.access };
  const secrets: Record<string, string> = {};
  if (form.auth === 'service') secrets.GOOGLE_SERVICE_ACCOUNT = JSON.stringify(JSON.parse(form.serviceJson));
  else Object.assign(secrets, { GOOGLE_CLIENT_ID: form.clientId.trim(), GOOGLE_CLIENT_SECRET: form.clientSecret.trim(), GOOGLE_REFRESH_TOKEN: form.refreshToken.trim() });

  const drives = form.drives.map(d => ({ id: driveIdFrom(d.input), name: d.name.trim() }));
  if (drives.length > 1) { values.DRIVES = JSON.stringify(drives); values.ROOT_LABEL = form.topLabel.trim() || 'All drives'; }
  else { values.DRIVE_ID = drives[0].id; values.ROOT_LABEL = drives[0].name || 'My Drive'; }
  if (form.searchAll) values.SEARCH_ALL_DRIVES = 'true';

  if (form.theme !== 'dark') values.DEFAULT_THEME = form.theme;
  if (!form.showSizes) values.SHOW_FILE_SIZE = 'false';
  if (!form.showModified) values.SHOW_MODIFIED = 'false';
  if (!form.showQuota) values.SHOW_QUOTA = 'false';
  if (!form.renderReadme) values.RENDER_README = 'false';
  if (!form.renderHead) values.RENDER_HEAD_MD = 'false';
  if (form.hideFooter) values.HIDE_FOOTER = 'true';
  if (form.footerText.trim()) values.FOOTER_TEXT = form.footerText.trim();
  if (form.footerLink.trim()) values.FOOTER_LINK = form.footerLink.trim();
  if (form.contactLink.trim()) values.CONTACT_LINK = form.contactLink.trim();
  if (!form.credit) values.SHOW_CREDIT = 'false';

  if (form.adminPass) { values.ADMIN_USERNAME = form.adminUser.trim() || 'admin'; secrets.ADMIN_PASSWORD = form.adminPass; }
  if (form.private) {
    values.INDEX_PUBLIC = 'false';
    const users = form.users.filter(u => u.username.trim() && u.password).map(u => ({ username: u.username.trim(), password: u.password }));
    if (users.length) secrets.INDEX_USERS = JSON.stringify(users);
    if (form.protectLinks) values.PROTECT_FILE_LINK = 'true';
  }
  if (Number(form.sessionDays) > 0) values.SESSION_DAYS = form.sessionDays;
  if (form.googleLogin) {
    values.GOOGLE_LOGIN = 'true';
    if (form.private && emailList(form.googleUsers).length) values.GOOGLE_LOGIN_USERS = emailList(form.googleUsers).join(',');
    if (emailList(form.adminEmails).length) values.ADMIN_EMAILS = emailList(form.adminEmails).join(',');
    if (form.auth === 'service') { values.LOGIN_CLIENT_ID = loginClient().id; secrets.LOGIN_CLIENT_SECRET = loginClient().secret; }
  }
  if (!form.videoDownload) values.DISABLE_VIDEO_DOWNLOAD = 'true';
  if (!form.audioDownload) values.DISABLE_AUDIO_DOWNLOAD = 'true';
  const origin = downloadOrigin(); if (origin && origin !== 'invalid') values.DOWNLOAD_ORIGIN = origin;
  if (form.debug) values.DEBUG = 'true';
  // Google Drive Index options: only non-default values are written.
  if (form.folderPasswords) values.FOLDER_PASSWORDS = 'true';
  if (Number(form.pageSize) !== 100) values.FILES_PAGE_SIZE = String(Number(form.pageSize));
  if (Number(form.searchPageSize) !== 100) values.SEARCH_PAGE_SIZE = String(Number(form.searchPageSize));
  if (Number(form.linkDays) !== 7) values.LINK_EXPIRY_DAYS = String(Number(form.linkDays));
  if (form.linkIpLock) values.LINK_IP_LOCK = 'true';
  if (form.private && !form.anonymousLinks) values.DISABLE_ANONYMOUS_DOWNLOAD = 'true';
  if (form.corsDownloads) values.CORS_DOWNLOADS = 'true';
  if (form.directLinkProtection) values.DIRECT_LINK_PROTECTION = 'true';
  const regions = emailList(form.blockedRegions); if (regions.length) values.BLOCKED_REGIONS = regions.map(r => r.toUpperCase()).join(',');
  const asns = emailList(form.blockedAsns); if (asns.length) values.BLOCKED_ASNS = asns.join(',');
  return { values, secrets };
}

export async function generate(): Promise<string> {
  const source = await loadTemplate();
  const { values, secrets } = settings();
  const config = form.embed ? { ...values, ...secrets } : values;
  return source.replace(MARKER + '{}', () => configSource(config));
}

export function download(code: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  link.download = 'worker.js';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const preload = () => { void loadTemplate().catch(() => {}); };
