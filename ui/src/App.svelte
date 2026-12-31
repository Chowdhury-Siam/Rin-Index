<script lang="ts">
  import { displayPath } from './lib/format';
  import { onMount } from 'svelte';
  import Shell from './ui/Shell.svelte';
  import BrowserPage from './pages/BrowserPage.svelte';
  import SearchPage from './pages/SearchPage.svelte';
  import UploadPage from './pages/UploadPage.svelte';
  import PreviewPage from './pages/PreviewPage.svelte';
  import LoginPage from './pages/LoginPage.svelte';
  import UsersPage from './pages/UsersPage.svelte';
  import DrivesPage from './pages/DrivesPage.svelte';
  import EmptyState from './ui/EmptyState.svelte';
  import SiteFooter from './ui/SiteFooter.svelte';
  import { appState, navigate, redirect, refreshConfig, refreshQuota, syncLocation } from './lib/stores.svelte';
  import { api, browseUrl, message, parseLocation, searchUrl } from './lib/api';
  import { FOLDER_MIME } from '../../shared/types';
  import { uploadQueue, resetUploadQueue } from './lib/uploads.svelte';
  const route = $derived(appState.url.pathname);
  // Google Drive Index addresses: /N:/Folder/ (browse), /N:/Folder/file?a=view (preview), /N:search?q= (search).
  const location_ = $derived(parseLocation(route));
  let openError = $state('');
  let previousPrincipal: string | undefined;
  $effect(() => {
    const config = appState.config; if (!config) return;
    const principal = config.admin ? 'admin' : config.viewer || '';
    if (previousPrincipal !== undefined && principal !== previousPrincipal) resetUploadQueue();
    previousPrincipal = principal;
  });

  // Older Amaterasu addresses and Google Drive Index's ID links all land on the new addresses.
  $effect(() => {
    const url = appState.url, params = url.searchParams;
    if (route === '/' && params.has('driveid')) redirect('/open/' + encodeURIComponent(params.get('driveid')!) + (params.get('view') === 'true' ? '?a=view' : ''));
    else if (route === '/fallback' && params.has('id')) redirect('/open/' + encodeURIComponent(params.get('id')!) + (params.has('a') ? '?a=view' : ''));
    else if (route === '/' && params.has('path')) redirect(browseUrl(params.get('path')!, Number(params.get('drive')) || 0));
    else if (route === '/search') redirect(searchUrl(params.get('q') || '', Number(params.get('drive')) || 0));
    else if (route.startsWith('/preview/')) redirect('/open/' + route.slice(9) + '?a=view');
    else if (route === '/' && appState.config && !appState.config.multiDrive) redirect('/0:/');
  });
  // `/open/<id>` finds the item in whichever drive holds it, then shows its address.
  $effect(() => {
    if (!route.startsWith('/open/')) return;
    const id = displayPath(route.slice(6)), view = appState.url.searchParams.has('a'), controller = new AbortController(); openError = '';
    api.file(id, controller.signal).then(({ file, path, drive }) => { if (!controller.signal.aborted) redirect(`/${drive}:${path}` + (file.mimeType !== FOLDER_MIME && view ? '?a=view' : '')); }).catch(e => { if (!controller.signal.aborted) openError = message(e); });
    return () => controller.abort();
  });
  const loadQuota = () => { if (appState.config && !appState.config.signInRequired && (appState.config.display?.showQuota !== false || appState.config.admin)) void refreshQuota(); };
  async function load() { await refreshConfig(); loadQuota(); }
  onMount(() => {
    void load();
    const pop = () => syncLocation();
    // Any API call that finds the visitor signed out brings back the sign-in page.
    const signin = () => { void load(); };
    window.addEventListener('popstate', pop); window.addEventListener('amaterasu:signin', signin);
    return () => { window.removeEventListener('popstate', pop); window.removeEventListener('amaterasu:signin', signin); };
  });
  /** In-app navigation, except for downloads and the file itself (a GDI file address without `?a=` is the file). */
  function click(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element)?.closest('a'); if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href); if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.hash || ['/download.aspx', '/logout', '/findpath'].includes(url.pathname)) return;
    const parsed = parseLocation(url.pathname);
    if (parsed && !parsed.command && !parsed.path.endsWith('/') && !url.searchParams.has('a')) return;
    event.preventDefault(); navigate(url.pathname + url.search);
  }
  function keydown(event: KeyboardEvent) { if (event.key.toLowerCase() === 'f' && (event.metaKey || event.ctrlKey) && !document.querySelector('dialog[open]')) { const input = document.getElementById('file-search') as HTMLInputElement | null; if (input) { event.preventDefault(); input.focus(); input.select(); } } }
  function leaving(event: BeforeUnloadEvent) { if (uploadQueue.jobs.some(job => ['uploading', 'queued', 'paused'].includes(job.status))) { event.preventDefault(); event.returnValue = ''; } }
  const driveExists = $derived(!location_ || !appState.config || location_.drive < (appState.config.drives?.length || 1));
</script>
<svelte:window onclick={click} onkeydown={keydown} onbeforeunload={leaving} />
{#if appState.config?.signInRequired}<main id="main" class="gate-page"><LoginPage gate /><SiteFooter /></main>{:else}
<Shell>
  {#if appState.configError}<div class="feedback config-feedback" data-tone="danger" role="alert"><span>{appState.configError}</span><button class="btn-quiet" type="button" onclick={() => { void load(); }}>Reconnect</button></div>{/if}
  {#if location_ && !driveExists}<EmptyState title="Drive not found" description="This index has no drive at that address."><a class="btn btn-primary" href="/0:/">Open the first drive</a></EmptyState>
  {:else if location_?.command === 'search'}{#key location_.drive}<SearchPage />{/key}
  {:else if location_ && !location_.command}{#if location_.path.endsWith('/')}<BrowserPage path={location_.path} />{:else}{#key location_.drive}<PreviewPage path={location_.path} />{/key}{/if}
  {:else if location_}<EmptyState title="Page not found" description="This address doesn’t point to a page in your index."><a class="btn btn-primary" href="/0:/">Browse files</a></EmptyState>
  {:else if route === '/'}{#if appState.config?.multiDrive}<DrivesPage />{:else}<div class="loading-state" role="status"><span class="spinner"></span>Opening your files…</div>{/if}
  {:else if route === '/uploads'}<UploadPage />
  {:else if route === '/login'}<LoginPage />
  {:else if route === '/users'}<UsersPage />
  {:else if route.startsWith('/open/') || route.startsWith('/preview/') || route === '/fallback' || route === '/search'}<EmptyState title={openError ? 'Could not open this item' : 'Opening item…'} description={openError || 'Finding where it is in this index.'} />
  {:else}<EmptyState title="Page not found" description="This address doesn’t point to a page in your index."><a class="btn btn-primary" href="/">Browse files</a></EmptyState>{/if}
</Shell>{/if}
