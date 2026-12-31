<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { displayPath } from '../lib/format';
  import { api, browseUrl, crumbUrl, message, rememberFolder, canWrite } from '../lib/api';
  import { appState, refreshQuota, toast } from '../lib/stores.svelte';
  import type { Listing, DriveFile } from '../../../shared/types';
  import { bytes } from '../lib/format';
  import Icon from '../ui/Icon.svelte';
  import Select from '../ui/Select.svelte';
  import FileList from '../ui/FileList.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Modal from '../ui/Modal.svelte';
  import FolderPicker from '../ui/FolderPicker.svelte';
  import SelectionBar from '../ui/SelectionBar.svelte';
  import Checkbox from '../ui/Checkbox.svelte';
  import { rawUrl, ApiError } from '../lib/api';
  import { FOLDER_MIME } from '../../../shared/types';
  import { remember, recall, forgetListings } from '../lib/listing-cache';
  import { markdown } from '../lib/markdown';
  import PasswordPrompt from '../ui/PasswordPrompt.svelte';
  import { shelf,favorite } from '../lib/shelf.svelte';
  import { folderOrder } from '../lib/folder-playback';
  let { path }: { path: string } = $props();
  // Set when folders here share a name: picks the exact one.
  const folderHint = $derived(appState.url.searchParams.get('id') || '');
  let data = $state<Listing | null>(null), busy = $state(false), error = $state(''), grid = $state(appState.config?.sitePreferences?.grid ?? false), selected = $state<string[]>([]), revision = $state(0);
  const sort = $derived(appState.folderOrder.sort), direction = $derived(appState.folderOrder.dir);
  function setOrder(sort: string, direction: string) { appState.folderOrder = folderOrder(sort, direction); }
  let action = $state<'folder' | 'rename' | 'move' | 'trash' | 'copy' | 'bulkRename' | null>(null), item = $state<DriveFile | null>(null), actionIds = $state<string[]>([]), name = $state(''), destination = $state('/'), saving = $state(false), actionError = $state('');
  const canUpload = $derived(canWrite(appState.config, 'upload'));
  const canCreate = $derived(canWrite(appState.config, 'createFolder'));
  const canMove = $derived(canWrite(appState.config, 'move'));
  const canTrash = $derived(canWrite(appState.config, 'trash'));
  const canRename=$derived(canWrite(appState.config,'rename'));
  const canManage=$derived(canMove||canTrash||canRename||canWrite(appState.config,'copy'));
  let renameFind=$state(''),renameReplace=$state(''),duplicateOnly=$state(false);
  const duplicates=$derived(new Set((data?.files||[]).filter(f=>f.md5Checksum&&(data?.files||[]).some(g=>g.id!==f.id&&g.md5Checksum===f.md5Checksum)).map(f=>f.id)));
  const folderFavorite=$derived(!!data&&shelf().favorites.some(f=>f.id===data?.folder.id));
  const display = $derived(appState.config?.display);
  let readme = $state(''), head = $state(''), filter = $state(''), locked = $state(false), sentinel = $state<HTMLElement | null>(null);
  // Google Drive Index shows a folder's HEAD.md above its files and README.md below them.
  function notes(pattern: RegExp, enabled: boolean | undefined, set: (text: string) => void) {
    const file = enabled ? data?.files.find(f => pattern.test(f.name) && Number(f.size || 0) <= 512 * 1024) : undefined;
    set(''); if (!file) return;
    const controller = new AbortController();
    fetch(rawUrl(file.id), { signal: controller.signal }).then(r => r.ok ? r.text() : '').then(text => { if (!controller.signal.aborted) set(text); }).catch(() => {});
    return () => controller.abort();
  }
  $effect(() => notes(/^readme\.md$/i, display?.renderReadme, text => readme = text));
  $effect(() => notes(/^head\.md$/i, display?.renderHead, text => head = text));
  // Filters the loaded items by name, like Google Drive Index's "Filter files…" box.
  // Google Drive Index's count bar: items, then files and their total size.
  const summary = $derived.by(() => {
    if (!data) return '';
    if (!data.files.length) return 'Empty folder';
    const files = data.files.filter(f => f.mimeType !== FOLDER_MIME), total = files.reduce((sum, f) => sum + Number(f.size || 0), 0);
    return `${data.files.length}${data.nextPageToken ? '+' : ''} items · ${files.length} ${files.length === 1 ? 'file' : 'files'}, ${bytes(total)}`;
  });
  const shown=$derived(data?data.files.filter(f=>(!duplicateOnly||duplicates.has(f.id))&&(!filter.trim()||f.name.toLowerCase().includes(filter.trim().toLowerCase()))):[]);
  // Infinite scroll: the next page loads as the end of the list comes into view.
  $effect(() => {
    const target = sentinel; if (!target || !data?.nextPageToken) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && !busy) void more(); }, { rootMargin: '400px 0px' });
    observer.observe(target); return () => observer.disconnect();
  });
  const quota = $derived(appState.quota?.storageQuota);
  let sizing = $state(false), lastRevision = 0;
  /** Shows a listing, then fills in folder totals, which can take Google many requests, without holding up the files. */
  function show(result: Listing, controller: AbortController) {
    if (folderHint) rememberFolder(result.path, result.folder.id);
    data = result; appState.directory = { path: result.path, files: result.files, updated: Date.now() }; appState.breadcrumbs = result.breadcrumbs; appState.currentPath = result.path;
    if (display?.showSizes === false || result.files.every(f => f.mimeType !== FOLDER_MIME || f.folderSize !== undefined)) return;
    sizing = true;
    api.sizes(result.path, { sort, dir: direction, ...(folderHint ? { id: folderHint } : {}) }, controller.signal).then(({ sizes, totalSize }) => {
      if (controller.signal.aborted || data?.path !== result.path) return;
      const files = data.files.map(f => f.id in sizes ? { ...f, folderSize: sizes[f.id] } : f);
      data = { ...data, files, totalSize: data.nextPageToken ? null : totalSize };
      remember(appState.drive, result.path + folderHint, sort, direction, data);
    }).catch(() => {}).finally(() => { if (!controller.signal.aborted) sizing = false; });
  }
  $effect(() => {
    const current = path, order = sort, dir = direction, drive = appState.drive, hint = folderHint;
    // Refresh and changes made here skip the remembered copy.
    if (revision !== lastRevision) { lastRevision = revision; forgetListings(); }
    const controller = new AbortController(); error = ''; locked = false; selected = []; filter = ''; sizing = false; appState.currentPath = current;
    // A folder seen moments ago appears at once, the way Google Drive Index feels, and quietly refreshes.
    const cached = recall(drive, current + hint, order, dir);
    if (cached) { data = cached; busy = false; appState.breadcrumbs = cached.breadcrumbs; } else { data = null; busy = true; }
    api.files(current, { sort: order, dir, ...(hint ? { id: hint } : {}) }, controller.signal).then(result => { if (controller.signal.aborted) return; remember(drive, current + hint, order, dir, result); show(result, controller); }).catch(e => { if (controller.signal.aborted) return; if (e instanceof ApiError && e.passwordRequired) { locked = true; data = null; appState.breadcrumbs = []; } else if (!cached) error = message(e); }).finally(() => { if (!controller.signal.aborted) busy = false; });
    return () => controller.abort();
  });
  async function more() { if (!data?.nextPageToken) return; const original = data; let current = original; busy = true; error = ''; try { const next = await api.files(path, { sort, dir: direction, pageToken: data.nextPageToken, ...(folderHint ? { id: folderHint } : {}) }); if (data === original) { data = { ...next, files: [...original.files, ...next.files], totalSize: null }; current = data; appState.directory = { path: data.path, files: data.files, updated: Date.now() }; } } catch (e) { if (data === original) error = message(e); } finally { if (data === current) busy = false; } }
  function choose(id: string) { selected = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]; }
  function open(next: typeof action, file?: DriveFile) { action = next; item = file || null; actionIds = file ? [file.id] : [...selected]; name = next==='rename'||next==='copy'?file?.name||'':'';renameFind='';renameReplace=''; destination = '/'; actionError = ''; }
  function dropMove(id:string,target:DriveFile){const file=data?.files.find(f=>f.id===id);if(!canMove||!file||!target.path||target.duplicate)return;open('move',file);destination=target.path;}
  async function save() {
    if (saving || !action) return; saving = true; actionError = '';
    try {
      if (action === 'folder') { await api.folder(path, name, false, data?.folder.id); toast('Folder created.'); }
      else if (action === 'rename' && item) { await api.rename(path, item.id, name, data?.folder.id); toast('File renamed.'); }
      else if(action==='copy'&&item){await api.copy(path,item.id,name,destination,data?.folder.id||'');toast('File copied.');}
      else if(action==='bulkRename'){if(!renameFind)throw new Error('Enter text to replace.');const files=(data?.files||[]).filter(f=>actionIds.includes(f.id)&&f.name.includes(renameFind));if(!files.length)throw new Error('No matching selected names.');const failed=[];for(const file of files)try{await api.rename(path,file.id,file.name.split(renameFind).join(renameReplace),data?.folder.id);}catch(e){failed.push(file.name+': '+message(e));}if(failed.length){revision++;actionError=failed.join(' · ');return;}toast('Selected files renamed.');}
      else {
        const results = await api.batch(action as 'move' | 'trash', path, actionIds, destination, data?.folder.id), failed = results.filter(r => !r.ok);
        if (failed.length) { actionError = failed.map(r => r.error).join(' '); selected = failed.map(r => r.id); actionIds = [...selected]; revision++; return; }
        toast(action === 'move' ? 'Selection moved.' : 'Selection moved to trash.');
      }
      action = null; revision++; void refreshQuota();
    } catch (e) { actionError = message(e); } finally { saving = false; }
  }
</script>
<div class="page browser-page">
  <header class="page-head spread"><div><h1>{data?.breadcrumbs.at(-1)?.name || (path === '/' ? appState.config?.rootLabel || t("My Drive") : displayPath(path.split('/').filter(Boolean).at(-1) || 'Files'))}</h1><p>{t("Browse, preview, and share your files.")}</p></div><div class="cluster">{#if data}<button class="btn-quiet" type="button" onclick={()=>favorite({...data!.folder,path:data!.path,drive:appState.drive})}>{folderFavorite?t("Remove favorite"):t("Favorite folder")}</button>{/if}{#if data&&appState.config?.admin&&appState.config.managedUsersEnabled}<a class="btn btn-quiet" href={'/shares?mode=folder&id='+encodeURIComponent(data.folder.id)}>{t("Share folder")}</a>{/if}{#if canCreate}<button class="btn-quiet" type="button" onclick={() => open('folder')}><Icon name="plus" />{t("New folder")}</button>{/if}{#if canUpload}<a class="btn btn-primary" href={'/uploads?' + new URLSearchParams({ drive: String(appState.drive), path, ...(data?.folder.id && folderHint ? { id: data.folder.id } : {}) })}><Icon name="upload" />{t("Upload files")}</a>{/if}</div></header>
  {#if locked}<PasswordPrompt {path} onunlock={() => revision++} />{:else}
  {#if head}<section class="panel panel-pad readme-panel head-panel" aria-label="HEAD.md"><article class="markdown-preview">{@html markdown(head)}</article></section>{/if}
  <div class="stats compact-stats"><div class="stat panel"><div class="stat-head"><Icon name="folder" /><h3>{t("Items")}</h3></div><strong class="stat-value">{data ? data.files.length + (data.nextPageToken ? '+' : '') : '–'}</strong><span class="stat-note">{data?.nextPageToken ? t("More items available below") : t("Files and folders")}</span></div>{#if display?.showSizes !== false}<div class="stat panel"><div class="stat-head"><Icon name="drive" /><h3>{t("Folder size")}</h3></div><strong class="stat-value">{sizing && data?.totalSize == null ? '…' : bytes(data?.totalSize)}</strong><span class="stat-note">{sizing ? t("Adding up folders…") : data?.totalSize == null ? t("Too large to total quickly") : t("Includes nested files")}</span></div>{/if}{#if display?.showQuota !== false}<div class="stat panel"><div class="stat-head"><Icon name="drive" /><h3>{t("Storage used")}</h3></div><strong class="stat-value">{bytes(quota?.usage)}</strong><span class="stat-note">{quota?.limit ? t("of ") + bytes(quota.limit) + t(" total storage") : quota ? t("No account limit reported") : t("Storage information unavailable")}</span></div>{/if}</div>
  <section class="panel file-panel" aria-label={t("Drive explorer")}>
    {#if selected.length && data}<SelectionBar allSelected={selected.length === data.files.length} onselectall={(checked) => selected = checked ? data!.files.map(file => file.id) : []} managed={canMove || canTrash || canRename} files={data.files.filter(file => selected.includes(file.id))} onclear={() => selected = []}>{#if canRename}<button class="btn-quiet" type="button" onclick={()=>open('bulkRename')}>{t("Bulk rename")}</button>{/if}{#if canMove}<button class="btn-quiet" type="button" onclick={() => open('move')}><Icon name="move" />{t("Move")}</button>{/if}{#if canTrash}<button class="btn-danger" type="button" onclick={() => open('trash')}><Icon name="trash" />{t("Trash")}</button>{/if}</SelectionBar>
    {:else}
    <div class="explorer-toolbar spread"><div class="cluster">{#if data && data.breadcrumbs.length > 1}<a class="btn btn-icon" href={crumbUrl(data.breadcrumbs.at(-2)!)} aria-label={t("Go to parent folder")}><Icon name="back" /></a>{/if}<h2>{t("Files")}</h2><button type="button" class="btn-icon" aria-label={t("Refresh folder")} disabled={busy} onclick={() => revision++}><Icon name="refresh" size={16} /></button>{#if data?.files.length}<Checkbox class="select-all" label={t("Select all")} text={t("Select all")} checked={selected.length === data.files.length} indeterminate={selected.length > 0 && selected.length < data.files.length} onchange={(checked) => selected = checked ? data!.files.map(f => f.id) : []} />{/if}</div><div class="cluster">{#if data && data.files.length > 1}<label class="filter-field"><Icon name="search" size={15} /><input type="search" bind:value={filter} placeholder={t("Filter files…")} aria-label={t("Filter the loaded files by name")} /></label>{/if}<button class="btn-quiet" type="button" aria-pressed={duplicateOnly} onclick={()=>duplicateOnly=!duplicateOnly}>{duplicateOnly?t("All files"):t("Duplicates (")+duplicates.size+')'}</button><div class="sort-label"><span>{t("Sort by")}</span><div class="sort-select"><Select label={t("Sort files")} value={sort} onchange={(value) => setOrder(value, direction)} options={[{ value: 'name', label: 'Name' }, { value: 'size', label: 'Size' }, { value: 'modifiedTime', label: 'Modified' }]} /></div></div><button class="btn-icon" type="button" onclick={() => setOrder(sort, direction === 'asc' ? 'desc' : 'asc')} aria-label={direction === 'asc' ? t("Sort descending") : t("Sort ascending")}><Icon name="list" size={16} /><span class="sort-direction">{direction === 'asc' ? '↑' : '↓'}</span></button><div class="segmented" aria-label={t("View")}><button type="button" class:active={!grid} aria-pressed={!grid} aria-label={t("List view")} onclick={() => grid = false}><Icon name="list" size={16} /></button><button type="button" class:active={grid} aria-pressed={grid} aria-label={t("Grid view")} onclick={() => grid = true}><Icon name="grid" size={16} /></button></div></div></div>
    {/if}
    {#if error}<div class="feedback" data-tone="danger" role="alert"><Icon name="alert" /><span>{t(error)}</span><button class="btn-quiet" type="button" onclick={() => revision++}>{t("Retry")}</button></div>{/if}
    {#if busy && !data}<div class="loading-state" role="status"><span class="spinner"></span>{t("Loading files…")}</div>{:else if data?.files.length && !shown.length}<EmptyState icon="search" title={t("No matching files")} description={t("Nothing loaded here has “") + filter.trim() + t("” in its name.") + (data.nextPageToken ? t(" Scroll down to load more.") : '')} />{:else if data?.files.length}<FileList files={shown} {grid} {selected} onselect={choose} {sort} dir={direction} onsort={(field) => setOrder(field, sort === field && direction === 'asc' ? 'desc' : 'asc')} manageable={canManage} ondropmove={canMove?dropMove:undefined} onmanage={(next, file) => open(next, file)} />{:else if !error}<EmptyState title={t("This folder is empty")} description={canManage ? t("Upload a file or create a folder to get started.") : t("Files will appear here when they are added.")} />{/if}
    {#if data?.nextPageToken}<div class="load-more" bind:this={sentinel}><button class="btn-quiet" type="button" disabled={busy} onclick={more}>{busy ? t("Loading…") : t("Load more files")}</button></div>{/if}
    <footer class="explorer-footer spread"><span class="small muted numeric">{data ? summary : t("Drive explorer")}</span><a class="btn btn-link" href={'/api/links?' + new URLSearchParams({ drive: String(appState.drive), path, ...(folderHint ? { id: folderHint } : {}) })} download><Icon name="download" size={14} />{t("Download links")}</a></footer>
  </section>
  {/if}
  {#if readme && !locked}<section class="panel panel-pad readme-panel" aria-label="README.md"><p class="readme-label small muted"><Icon name="file" size={14} />README.md</p><article class="markdown-preview">{@html markdown(readme)}</article></section>{/if}
</div>
{#if action}
  <Modal title={action === 'folder' ? t("New folder") : action === 'rename' ? t("Rename item") : action === 'move' ? t("Move selection") : action==='copy'?t("Copy file"):action==='bulkRename'?t("Bulk rename"):t("Move to trash")} onclose={() => { if (!saving) action = null; }}>
    {#if action === 'folder' || action === 'rename'}<form id="manage-form" onsubmit={(e) => { e.preventDefault(); void save(); }}><label class="field"><span>{action === 'folder' ? t("Folder name") : t("Name")}</span><input required maxlength="500" bind:value={name} disabled={saving} autocomplete="off" /></label></form>{:else if action==='copy'}<label class="field"><span>{t("Copy name")}</span><input bind:value={name} required/></label><FolderPicker bind:value={destination}/>{:else if action==='bulkRename'}<label class="field"><span>{t("Find text")}</span><input bind:value={renameFind}/></label><label class="field"><span>{t("Replace with")}</span><input bind:value={renameReplace}/></label>{:else if action === 'move'}<p>{t("Choose a destination for")} {actionIds.length} {actionIds.length === 1 ? t("item") : t("items")}.</p><FolderPicker bind:value={destination} excluded={actionIds} />{:else}<p>{actionIds.length === 1 && item ? `“${item.name}”` : `${actionIds.length}${t(" items")}`} {t("will move to Google Drive’s trash. You can restore them from Google Drive for 30 days.")}</p>{/if}
    {#if actionError}<p class="feedback" data-tone="danger" role="alert">{t(actionError)}</p>{/if}
    {#snippet actions()}<button class="btn-quiet" type="button" disabled={saving} onclick={() => action = null}>{t("Cancel")}</button><button class={action === 'trash' ? 'btn-danger' : 'btn-primary'} type="button" disabled={saving || ((action === 'folder' || action === 'rename') && !name.trim())} onclick={save}>{saving ? t("Saving…") : action === 'trash' ? t("Move to trash") : action === 'move' ? t("Move here") : action === 'folder' ? t("Create folder") : action==='copy'?t("Copy here"):action==='bulkRename'?t("Rename selection"):t("Save name")}</button>{/snippet}
  </Modal>
{/if}
