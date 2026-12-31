<script lang="ts">
  import {t,locale,setLanguage} from '../lib/i18n.svelte';
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import BrandMark from './BrandMark.svelte';
  import Toast from './Toast.svelte';
  import FileSearch from './FileSearch.svelte';
  import Progress from './Progress.svelte';
  import SiteFooter from './SiteFooter.svelte';
  import { appState, toggleTheme, endSession, toast } from '../lib/stores.svelte';
  import { message, browseUrl, crumbUrl, searchUrl, parseLocation, canWrite } from '../lib/api';
  import { bytes } from '../lib/format';
  import { uploadQueue } from '../lib/uploads.svelte';
  let { children }: { children: Snippet } = $props();
  let signingOut = $state(false), sessionError = $state('');
  async function signOut() { signingOut = true; sessionError = ''; try { await endSession(); toast('Signed out.'); } catch (error) { sessionError = message(error); } finally { signingOut = false; } }
  const route = $derived(appState.url.pathname);
  const activeUploads = $derived(uploadQueue.jobs.filter(j => j.status === 'uploading' || j.status === 'queued').length);
  // Google Drive Index addresses: /N:/path and /N:search.
  const gdi = $derived(parseLocation(route));
  const drives = $derived(appState.config?.drives || []);
  const links = $derived<{ label: string; href: string; icon: IconName; current: boolean }[]>([
    ...(appState.config?.multiDrive ? [{ label: appState.config.rootLabel || 'All drives', href: '/', icon: 'grid' as const, current: route === '/' }] : []),
    { label: 'Files', href: browseUrl(appState.currentPath), icon: 'folder', current: !!gdi && !gdi.command },
    { label: 'Search', href: searchUrl(''), icon: 'search', current: gdi?.command === 'search' },
    ...(canWrite(appState.config, 'upload') ? [{ label: 'Uploads', href: '/uploads?' + new URLSearchParams({ drive: String(appState.drive), path: appState.currentPath }), icon: 'upload' as const, current: route === '/uploads' }] : []),
    {label:'Favorites',href:'/favorites',icon:'folder',current:route==='/favorites'},
    {label:'History',href:'/history',icon:'play',current:route==='/history'},
    ...(appState.config?.admin ? [{label:'Share links',href:'/shares',icon:'link' as const,current:route==='/shares'},{label:'Dashboard',href:'/dashboard',icon:'grid' as const,current:route==='/dashboard'},{label:'Trash',href:'/trash',icon:'trash' as const,current:route==='/trash'},{label:'Website settings',href:'/settings',icon:'settings' as const,current:route==='/settings'}] : []),
    ...(appState.config?.admin ? [{ label: 'User management', href: '/users', icon: 'shield' as const, current: route === '/users' }] : []),
    ...(appState.config?.adminEnabled || appState.config?.managedUsersEnabled || appState.config?.viewer ? [{ label: appState.config?.admin ? 'Admin session' : appState.config?.viewer ? 'Account' : appState.config?.managedUsersEnabled ? 'Sign in' : 'Admin sign in', href: '/login', icon: 'shield' as const, current: route === '/login' }] : [])
  ].filter(link=>!appState.config?.sitePreferences?.hideSidebar?.includes(link.label)) as {label:string;href:string;icon:IconName;current:boolean}[]);
  const viewerName = $derived(appState.config?.viewer?.replace(/^google:/, '') || '');
  const quota = $derived(appState.quota?.storageQuota);
  const used = $derived(Number(quota?.usage || 0));
  const limit = $derived(quota?.limit ? Number(quota.limit) : null);
  const quotaPercent = $derived(limit ? used / limit * 100 : 0);
  const place = $derived(gdi?.command === 'search' ? 'Search' : route === '/uploads' ? 'Uploads' : route === '/login' ? 'Administrator' : gdi && !gdi.path.endsWith('/') ? 'Preview' : route === '/' ? (appState.config?.rootLabel || 'All drives') : 'Files');
</script>
<a class="skip-link" href="#main">{t("Skip to content")}</a>
<div class="shell">
  <aside class="sidebar" data-scheme="dark">
    <a class="sidebar-brand" href="/">{#if appState.config?.sitePreferences?.logo}<img src={appState.config.sitePreferences.logo} alt={t("Site logo")} width="34" height="34" referrerpolicy="no-referrer"/>{:else}<BrandMark />{/if}<span class="brand-lockup"><strong>Rin</strong><span>Index</span></span><span class="build-label">{appState.config?.version || '0.1.0'}</span></a>
    <nav aria-label={t("Application")}><p class="nav-group">{t("Workspace")}</p>{#each links as item (item.label)}<a href={item.href} class:selected={item.current} aria-current={item.current ? 'page' : undefined}><Icon name={item.icon} /><span>{t(item.label)}</span>{#if item.icon === 'upload' && activeUploads}<span class="nav-count">{activeUploads}</span>{/if}</a>{/each}{#if drives.length > 1}<p class="nav-group">{t("Drives")}</p>{#each drives as drive, index (index)}<a href={browseUrl('/', index)} class:selected={!!gdi && appState.drive === index} aria-current={gdi && appState.drive === index ? 'page' : undefined}><Icon name="drive" /><span class="truncate">{drive.name}</span><span class="nav-count numeric">{index}:</span></a>{/each}{/if}</nav>
    <div class="sidebar-foot">
      {#if appState.config?.display?.showQuota !== false}<div class="quota-widget"><div class="spread"><span class="cluster"><Icon name="drive" size={16} />{t("Drive storage")}</span>{#if limit}<span class="numeric">{Math.round(quotaPercent)}%</span>{/if}</div>{#if quota}<Progress value={quotaPercent} label={t("Drive storage usage")} tone={quotaPercent > 80 ? 'warning' : ''} /><p class="small numeric">{bytes(quota.usage)}{limit ? t(" of ") + bytes(limit) : t(" used")}</p>{#if quotaPercent > 80}<p class="warning-text small">{t("Storage is nearly full.")}</p>{/if}{:else}<p class="small muted">{appState.quotaError ? t("Storage unavailable") : t("Loading storage…")}</p>{/if}</div>{/if}
      {#if appState.config?.adminEnabled || viewerName}<div class="command-card session-card"><span class="tile tile-lg command-tile"><Icon name="shield" size={20} /></span><p class="command-title">{appState.config?.admin ? t("Administrator") : viewerName ? t("Signed in") : t("Admin access")}</p><p class="command-text">{appState.config?.admin ? appState.config.readOnly ? t("Signed in with read-only access.") : t("You’re signed in. Upload and manage your files.") : viewerName ? viewerName : t("Sign in to upload and manage your files.")}</p>{#if appState.config?.admin || viewerName}<button class="command-btn" type="button" onclick={signOut} disabled={signingOut}>{signingOut ? t("Signing out…") : t("Sign out")}<Icon name="logout" size={16} /></button>{:else}<a class="btn command-btn" href="/login">{t("Sign in")}<Icon name="chevron" size={16} /></a>{/if}{#if sessionError}<p class="feedback" data-tone="danger" role="alert">{t(sessionError)}</p>{/if}</div>{/if}
      <p class="foot-note">{appState.config?.readOnly ? t("Read-only access") : appState.config?.admin ? t("Administrator signed in") : t("Public file index")} · <a href="/licenses/amaterasu.txt" target="_blank" rel="noreferrer">{t("License")}</a></p>
    </div>
  </aside>
  <div class="canvas"><header class="topbar"><a class="topbar-brand" href="/" aria-label={t("Rin Index home")}><BrandMark size={30} /></a><nav class="breadcrumbs" aria-label={t("Folder breadcrumb")}>{#if appState.config?.multiDrive && route !== '/'}<a class="crumb truncate" href="/">{appState.config.rootLabel || t("All drives")}</a><Icon name="chevron" size={14} class="crumb-sep" />{/if}{#each appState.breadcrumbs as crumb (crumb.id)}<a class="crumb truncate" href={crumbUrl(crumb)}>{crumb.name}</a><Icon name="chevron" size={14} class="crumb-sep" />{/each}<span class="crumb crumb-current">{t(place)}</span></nav><div class="topbar-actions"><FileSearch /><select class="language-select" aria-label={t("Language")} value={locale.language} onchange={e=>setLanguage(e.currentTarget.value as "en"|"bn")}><option value="en">{t("EN")}</option><option value="bn">বাংলা</option></select><button class="btn-icon icon-chip" type="button" onclick={toggleTheme} aria-label={t("Switch to ") + (appState.scheme === 'dark' ? t("light") : t("dark")) + t(" theme")}><Icon name={appState.scheme === 'dark' ? 'sun' : 'moon'} /></button></div></header><main id="main" tabindex="-1" class="dense">{@render children()}<SiteFooter /></main></div>
</div>
<Toast />

<style>.language-select{flex:0 0 4rem;width:4rem;min-width:0;min-height:var(--control-height);padding:0 .4rem;text-align:center;font-size:.8rem;border-radius:var(--radius);appearance:auto;-webkit-appearance:auto}</style>
