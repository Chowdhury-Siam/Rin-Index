<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { shelf,favorite,recent } from '../lib/shelf.svelte';
  import { untrack } from 'svelte';
  import { api, rawUrl, message, downloadUrl, canDownload, browseUrl, crumbUrl, itemUrl, streamUrl, ApiError } from '../lib/api';
  import PasswordPrompt from '../ui/PasswordPrompt.svelte';
  import ExternalPlayers from '../ui/ExternalPlayers.svelte';
  import ComicReader from '../ui/ComicReader.svelte';
  import MediaPlayer from '../ui/MediaPlayer.svelte';
  import { appState, redirect, navigate, toast, invalidateDirectory } from '../lib/stores.svelte';
  import { bytes, date } from '../lib/format';
  import { markdown } from '../lib/markdown';
  import type { DriveFile } from '../../../shared/types';
  import Icon from '../ui/Icon.svelte';
  import CopyButton from '../ui/CopyButton.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import { folderOrder, videoSiblings } from '../lib/folder-playback';
  /** The file's address inside the current drive, as in `/N:/Folder/file.ext?a=view`. */
  let { path: address }: { path: string } = $props();
  let file = $state<DriveFile | null>(null), path = $state(''), locked = $state(false), revision = $state(0), text = $state<string | null>(null), busy = $state(true), textBusy = $state(false), error = $state(''), textError = $state('');
  // The folder's other files: subtitles for a video, the playlist for audio, the gallery for images.
  let siblings = $state<DriveFile[]>([]), switchingVideo = $state(false);
  const order = $derived(folderOrder(appState.url.searchParams.get('sort') ?? appState.folderOrder.sort, appState.url.searchParams.get('dir') ?? appState.folderOrder.dir));
  $effect(() => {
    const params = appState.url.searchParams;
    if (params.has('sort')) appState.folderOrder = folderOrder(params.get('sort'), params.get('dir'));
  });
  $effect(() => {
    if (switchingVideo || !file || !/^(video|audio|image)\//.test(file.mimeType)) { siblings = []; return; }
    const current = file, parent = appState.breadcrumbs.at(-1), controller = new AbortController(), folder = parentPath;
    siblings = [];
    const hint: Record<string, string> = parent?.duplicate ? { id: parent.id } : {};
    const selectedOrder = order;
    const load = current.mimeType.startsWith('video/')
      ? Promise.all([
          videoSiblings(current.id, pageToken => api.files(folder, { ...hint, ...selectedOrder, ...(pageToken ? { pageToken } : {}) }, controller.signal), controller.signal),
          // Retain the original name-ordered subtitle discovery, even when sorting by size or time.
          selectedOrder.sort === 'name' && selectedOrder.dir === 'asc' ? Promise.resolve([]) :
            api.files(folder, hint, controller.signal).then(result => result.files.filter(f => /\.(vtt|srt|ass|ssa)$/i.test(f.name))).catch(() => [])
        ]).then(([ordered, subtitles]) => [...ordered, ...subtitles.filter(f => !ordered.some(item => item.id === f.id))])
      : api.files(folder, hint, controller.signal).then(result => result.files);
    load.then(files => { if (!controller.signal.aborted) siblings = files; }).catch(() => {});
    return () => controller.abort();
  });
  let slideshow=$state(false);
  $effect(()=>{if(!slideshow||images.length<2)return;const timer=setTimeout(()=>{if(imageAt>=images.length-1)slideshow=false;else showImage(1);},3500);return()=>clearTimeout(timer);});
  const images = $derived(file?.mimeType.startsWith('image/') ? siblings.filter(f => f.mimeType.startsWith('image/')) : []);
  const imageAt = $derived(images.findIndex(f => f.id === file?.id));
  const showImage = (step: number) => { const next = images[imageAt + step]; if (next) navigate(itemUrl(next)); };
  function galleryKeys(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (images.length < 2 || event.ctrlKey || event.metaKey || event.altKey || (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable))) return;
    if (event.key === 'ArrowLeft') showImage(-1); else if (event.key === 'ArrowRight') showImage(1); else return;
    event.preventDefault();
  }
  const parentPath = $derived((path || address).slice(0, (path || address).lastIndexOf('/') + 1) || '/');
  const media = $derived(!!file && (file.mimeType.startsWith('video/') || file.mimeType.startsWith('audio/')));
  // Google Drive Index's export choices for Docs, Sheets and Slides (`?fmt=`).
  const FORMATS: Record<string, string[]> = { 'application/vnd.google-apps.document': ['pdf', 'docx', 'txt'], 'application/vnd.google-apps.spreadsheet': ['pdf', 'xlsx', 'csv'], 'application/vnd.google-apps.presentation': ['pdf', 'pptx'] };
  const formats = $derived(file ? FORMATS[file.mimeType] || [] : []);
  const withFormat = (format: string) => { const url = new URL(downloadUrl(file!), location.origin); url.searchParams.set('fmt', format); return url.origin === location.origin ? url.pathname + url.search : url.href; };
  const workspace = $derived(file?.mimeType.startsWith('application/vnd.google-apps.') && !file.mimeType.endsWith('.folder'));
  const isText = $derived(!!file && (/^(text\/|application\/(json|javascript|xml|x-yaml))/.test(file.mimeType) || /\.(md|txt|srt|log|py|ts|js|rs|go|css|html|json|yaml|yml|sh)$/i.test(file.name)));
  const isMarkdown = $derived(!!file && /\.(md|markdown)$/i.test(file.name));
  $effect(() => {
    const current = address, controller = new AbortController(), auto = appState.url.searchParams.get('autoplay') === '1'; void revision;
    // Keep the same video element mounted during a same-folder next-video transition so fullscreen survives.
    const continuing = untrack(() => auto && file?.mimeType.startsWith('video/') && parentPath === current.slice(0, current.lastIndexOf('/') + 1));
    switchingVideo = !!continuing;
    if (!continuing) file = null;
    text = null; error = ''; textError = ''; locked = false; busy = !continuing;
    api.item(current, appState.url.searchParams.get('id') || '', controller.signal).then(data => { if (controller.signal.aborted) return; if (data.file.mimeType === 'application/vnd.google-apps.folder') { redirect(browseUrl(data.path)); return; } file = data.file; recent(data.file); path = data.path; appState.breadcrumbs = data.breadcrumbs; appState.currentPath = data.breadcrumbs.at(-1)?.path || '/'; }).catch(e => { if (controller.signal.aborted) return; if (e instanceof ApiError && e.passwordRequired) locked = true; else error = message(e); }).finally(() => { if (!controller.signal.aborted) { busy = false; switchingVideo = false; } });
    return () => controller.abort();
  });
  $effect(() => {
    if (!file || !isText) return;
    if (Number(file.size || 0) > 5 * 1024 * 1024) { textError = 'This file is larger than the 5 MiB text preview limit. Download it to read the full file.'; return; }
    const current = file, controller = new AbortController(); textBusy = true;
    (async () => {
      try {
        const response = await fetch(rawUrl(current.id), { signal: controller.signal });
        if (!response.ok || !response.body) throw new Error('Could not load the text preview. Download the file or try again.');
        const reader = response.body.getReader(), decoder = new TextDecoder(); let length = 0, content = '';
        for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.byteLength; if (length > 5 * 1024 * 1024) { await reader.cancel(); throw new Error('Text preview is limited to 5 MiB. Download this file to read it.'); } content += decoder.decode(part.value, { stream: true }); }
        if (!controller.signal.aborted) text = content + decoder.decode();
      } catch (e) { if (!controller.signal.aborted) textError = message(e); } finally { if (!controller.signal.aborted) textBusy = false; }
    })();
    return () => controller.abort();
  });
</script>
<svelte:window onkeydown={galleryKeys} />
<div class="page"><header class="page-head spread"><div class="preview-heading"><a class="btn btn-link" href={appState.breadcrumbs.length ? crumbUrl(appState.breadcrumbs.at(-1)!) : browseUrl(parentPath)}><Icon name="back" size={16} />{t("Back to folder")}</a><h1>{file?.name || t("File preview")}</h1></div></header>{#if locked}<PasswordPrompt path={parentPath} onunlock={() => revision++} />{:else if error}<div class="feedback" data-tone="danger" role="alert">{t(error)}</div>{:else if busy}<div class="loading-state" role="status"><span class="spinner"></span>{t("Loading preview…")}</div>{:else if file}<div class="split preview-split"><section class="panel preview-canvas" class:textual={isText} aria-label={t("File preview")}>{#if media}<MediaPlayer {file} {siblings} {order} autoplay={appState.url.searchParams.get('autoplay') === '1'} onerror={(text) => textError = text} />{:else if file.mimeType.startsWith('image/')}<img class="image-preview" src={rawUrl(file.id)} alt={file.name} onerror={() => textError = 'This image could not be displayed. Download the file to view it.'} />{#if images.length > 1}<div class="cluster playlist-controls"><button class="btn-quiet" type="button" disabled={imageAt <= 0} onclick={() => showImage(-1)} aria-keyshortcuts="ArrowLeft"><Icon name="skip-back" size={16} />{t("Previous")}</button><span class="small muted numeric">{imageAt + 1} {t("of")} {images.length}</span><button class="btn-quiet" type="button" onclick={()=>slideshow=!slideshow}>{slideshow?t("Stop slideshow"):t("Slideshow")}</button><button class="btn-quiet" type="button" disabled={imageAt >= images.length - 1} onclick={() => showImage(1)} aria-keyshortcuts="ArrowRight">{t("Next")}<Icon name="skip-forward" size={16} /></button></div>{/if}{:else if /\.cbz$/i.test(file.name)}<ComicReader id={file.id} size={Number(file.size||0)}/>{:else if file.mimeType === 'application/pdf'}<iframe title={t("PDF preview of ") + file.name} src={rawUrl(file.id)} class="document-preview"></iframe>{:else if isText}{#if textBusy}<div class="loading-state" role="status">{t("Loading text…")}</div>{:else if text !== null}{#if isMarkdown}<article class="markdown-preview">{@html markdown(text)}</article>{:else}<pre class="code text-preview"><code>{text}</code></pre>{/if}{/if}{:else}<EmptyState icon="file" title={workspace ? t("Google Workspace file") : t("No browser preview")} description={workspace ? t("Download an Office copy, or pick another format beside it.") : t("Download this file to open it in a compatible app.")} />{/if}{#if textError}<p class="feedback" data-tone="danger" role="alert">{t(textError)}</p>{/if}</section><aside class="panel panel-pad metadata-panel"><h2>{t("File details")}</h2>{#if appState.config?.admin&&appState.config.managedUsersEnabled&&file.mimeType.startsWith('image/')}<button class="btn-quiet" onclick={async()=>{try{const folder=appState.breadcrumbs.at(-1);if(folder){await api.cover(folder.id,file!.id);invalidateDirectory();toast('Folder cover updated.');}}catch(e){textError=message(e);}}}>{t("Set as folder cover")}</button>{/if}{#if appState.config?.admin&&appState.config.managedUsersEnabled}<a class="btn btn-quiet" href={'/shares?id='+encodeURIComponent(file.id)}>{t("Create protected share")}</a>{/if}<button class="btn-quiet" type="button" onclick={()=>favorite(file!)}>{shelf().favorites.some(f=>f.id===file?.id)?t("Remove favorite"):t("Add to favorites")}</button><dl class="kv"><div class="wide"><dt>{t("Name")}</dt><dd>{file.name}</dd></div><div><dt>{t("Size")}</dt><dd class="numeric">{bytes(file.size)}</dd></div><div><dt>{t("Modified")}</dt><dd class="numeric">{date(file.modifiedTime)}</dd></div><div><dt>{t("Created")}</dt><dd class="numeric">{date(file.createdTime)}</dd></div><div class="wide"><dt>{t("Type")}</dt><dd><code>{file.mimeType}</code></dd></div>{#if file.md5Checksum}<div class="wide"><dt>MD5</dt><dd><code>{file.md5Checksum}</code></dd></div>{/if}</dl>{#if canDownload(file, appState.config)}<a class="btn btn-primary" href={downloadUrl(file)} download><Icon name="download" />{workspace ? t("Download Office copy") : t("Download file")}</a>{#if workspace && formats.length}<div class="export-formats" role="group" aria-label={t("Download as")}><span class="small muted">{t("Download as")}</span>{#each formats as format (format)}<a class="btn btn-quiet" href={withFormat(format)} download>{format.toUpperCase()}</a>{/each}</div>{/if}{#if media}<ExternalPlayers url={streamUrl(file)} name={file.name} />{/if}{/if}<CopyButton value={location.origin + itemUrl(file)} label={t("Copy share link")} />{#if canDownload(file, appState.config)}<CopyButton value={new URL(downloadUrl(file), location.origin).href} label={t("Copy direct link")} /><label class="field"><span>{t("Direct link")}</span><input class="copy-field" readonly value={new URL(downloadUrl(file), location.origin).href} onclick={(e) => e.currentTarget.select()} /></label>{/if}</aside></div>{/if}</div>
