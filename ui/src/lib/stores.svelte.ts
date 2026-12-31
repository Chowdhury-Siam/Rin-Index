import {applyDefaultLanguage,t} from './i18n.svelte';
import type { Breadcrumb, PublicConfig, DriveAboutResponse, DriveFile } from '../../../shared/types';
import { api, parseLocation, setActiveDrive } from './api';
import { forgetListings } from './listing-cache';
import type { FolderOrder } from './folder-playback';
export const appState = $state({
  url: new URL(location.href),
  config: null as PublicConfig | null,
  configError: '',
  quota: null as DriveAboutResponse | null,
  quotaError: '',
  breadcrumbs: [] as Breadcrumb[],
  currentPath: '/',
  drive: 0,
  folderOrder: { sort: 'name', dir: 'asc' } as FolderOrder,
  directory: { path: '', files: [] as DriveFile[], updated: 0 },
  scheme: document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark',
  toasts: [] as { id: number; text: string; tone: 'success' | 'info' }[]
});
/** Reads the address bar: `/N:/path` selects drive N (Google Drive Index style); other pages keep the drive or take `?drive=N`. */
export function syncLocation() {
  appState.url = new URL(location.href);
  const parsed = parseLocation(appState.url.pathname), query = appState.url.searchParams.get('drive');
  const drive = parsed ? parsed.drive : query !== null ? Number(query) : appState.drive;
  appState.drive = Number.isInteger(drive) && drive >= 0 ? drive : 0; setActiveDrive(appState.drive);
}
export function navigate(url: string) { history.pushState(null, '', url); syncLocation(); window.scrollTo(0, 0); }
/** Replaces the address without a history entry (redirects). */
export function redirect(url: string) { history.replaceState(null, '', url); syncLocation(); }
export function toggleTheme() { document.documentElement.classList.remove('amoled-mode'); appState.scheme = appState.scheme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.scheme = appState.scheme; try { localStorage.setItem('amaterasu-scheme', appState.scheme); } catch { /* Theme still works without storage. */ } }
export function toast(text: string, tone: 'success' | 'info' = 'success') { const id = Date.now() + Math.random(); appState.toasts.push({ id, text:t(text), tone }); setTimeout(() => { appState.toasts = appState.toasts.filter(t => t.id !== id); }, 5000); }
let configRequest = 0, latestConfig: Promise<PublicConfig | undefined> = Promise.resolve(undefined);
export function refreshConfig(): Promise<PublicConfig | undefined> {
  const request = ++configRequest;
  return latestConfig = (async () => {
    try {
      const config = await api.config();
      // A request started before sign-in or sign-out must not restore the previous session; it reports the newest one instead.
      if (request !== configRequest) return latestConfig;
      appState.config = config; applyDefaultLanguage(config.sitePreferences?.language); appState.configError = ''; document.title = config.siteName; applyDisplay();const icon=document.querySelector?.<HTMLLinkElement>('link[rel=icon]');if(icon)icon.href=config.sitePreferences?.favicon||'/brand/favicon.png';
      return config;
    } catch (error) {
      if (request !== configRequest) return latestConfig;
      appState.configError = t(error instanceof Error ? error.message : 'Could not connect to Drive.');
    }
  })();
}
/** Applies the index's default theme and accent, unless this visitor picked a theme themselves. */
function applyDisplay() {
  const display = appState.config?.display; if (!display) return;
  const root = document.documentElement;
  root.style.setProperty('--brand-hue', String(display.hue));
  const override=appState.config?.sitePreferences?.accent; if(override)root.style.setProperty('--custom-accent',override);else root.style.removeProperty('--custom-accent');
  if(override){const r=parseInt(override.slice(1,3),16)/255,g=parseInt(override.slice(3,5),16)/255,b=parseInt(override.slice(5,7),16)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,h=d===0?0:max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;root.style.setProperty('--brand-hue',String(h*60));} root.style.setProperty('--tint', String(display.tint));
  let stored: string | null = null; try { stored = localStorage.getItem('amaterasu-scheme'); } catch { /* No stored preference. */ }
  if (stored !== 'light' && stored !== 'dark') {
    const theme=appState.config?.sitePreferences?.theme || display.theme; root.classList.toggle('amoled-mode',theme==='amoled');
    const scheme = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme==='amoled'?'dark':theme;
    root.dataset.scheme = scheme; appState.scheme = scheme;
  }
}
export async function refreshQuota() { try { appState.quota = await api.quota(); appState.quotaError = ''; } catch (error) { appState.quotaError = t(error instanceof Error ? error.message : 'Storage information is unavailable.'); } }
export function invalidateDirectory() { appState.directory = { path: '', files: [], updated: 0 }; forgetListings(); }
export async function endSession() {
  await api.logout();
  if (appState.config) appState.config = { ...appState.config, admin: false, viewer: null, permissions: [] };
  invalidateDirectory();
  if (appState.config?.public === false) {
    appState.breadcrumbs = []; appState.currentPath = '/'; appState.quota = null; appState.quotaError = '';
    navigate('/login');
  }
  await refreshConfig();
}

syncLocation();
