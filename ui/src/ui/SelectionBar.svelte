<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import type { Snippet } from 'svelte';
  import type { DriveFile } from '../../../shared/types';
  import { FOLDER_MIME } from '../../../shared/types';
  import { itemUrl, downloadUrl, canDownload } from '../lib/api';
  import CopyButton from './CopyButton.svelte';
  import Icon from './Icon.svelte';
  import { toast, appState } from '../lib/stores.svelte';
  import Checkbox from './Checkbox.svelte';
  import { onMount, tick } from 'svelte';
  let { files, onclear, children, managed = false, allSelected = false, onselectall }: { files: DriveFile[]; onclear: () => void; children?: Snippet; managed?: boolean; allSelected?: boolean; onselectall?: (checked: boolean) => void } = $props();
  let toolbar: HTMLDivElement;
  onMount(() => { if (document.activeElement === document.body) toolbar.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }); });
  async function clearSelection() { onclear(); await tick(); document.querySelector<HTMLInputElement>('.select-all input')?.focus({ preventScroll: true }); }
  let downloading = $state(false), started = $state(false);
  const downloadable = $derived(files.filter(file => canDownload(file, appState.config)));
  const shareLinks = $derived(files.map(file => location.origin + itemUrl(file)).join('\n'));
  function downloadLinks() {
    const links = files.map(file => (file.mimeType === FOLDER_MIME ? location.origin + itemUrl(file) : new URL(downloadUrl(file), location.origin).href)).join('\n');
    const url = URL.createObjectURL(new Blob([links + '\n'], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'selected-file-links.txt'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function downloadFiles() {
    if (downloading || !downloadable.length) return;
    downloading = true; started = true;
    const targets = [...downloadable];
    try {
      for (const file of targets) {
        const anchor = document.createElement('a'); anchor.href = downloadUrl(file); anchor.download = file.name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      toast(`${targets.length} file ${targets.length === 1 ? 'download requested.' : 'downloads requested.'}`, 'info');
    } finally { downloading = false; }
  }
</script>
<div bind:this={toolbar} class="selection-bar" role="region" aria-label={t("Selected file actions")}>
  {#if onselectall}<Checkbox class="selection-master" label={t("Select all")} checked={allSelected} indeterminate={!allSelected} onchange={(checked) => checked ? onselectall?.(true) : clearSelection()} />{/if}
  <strong class="selection-count numeric" role="status">{files.length} {t("selected")}</strong>
  <div class="selection-actions">
    <button class="btn-primary selected-download" type="button" disabled={downloading || !downloadable.length} aria-label={t("Download selected files (") + downloadable.length + ')'} onclick={downloadFiles}><Icon name="download" size={16} /><span>{downloading ? t("Starting…") : t("Download")}</span></button>
    <CopyButton value={shareLinks} label={t("Copy links")} />
    <button class="btn-quiet save-selected-links" type="button" aria-label={t("Save selected links")} onclick={downloadLinks}><Icon name="link" size={16} /><span class="action-label">{t("Save links")}</span></button>
  </div>
  {#if managed && children}<div class="selection-manage">{@render children()}</div>{/if}
  <button class="btn-icon selection-clear" type="button" aria-label={t("Clear selection")} onclick={clearSelection}><Icon name="x" size={16} /></button>
  {#if started}<p class="selection-hint" role="status">{t("Files download separately. Allow multiple downloads if your browser asks.")}{#if downloadable.length < files.length} {t("Folders and restricted files are skipped.")}{/if}</p>{:else if !downloadable.length}<p class="selection-hint">{t("Open a folder to select files for download.")}</p>{/if}
</div>
