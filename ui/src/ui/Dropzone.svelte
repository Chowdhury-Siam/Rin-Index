<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import Icon from './Icon.svelte';
  let { onfiles, disabled = false }: { onfiles: (files: File[]) => void; disabled?: boolean } = $props();
  let dragging = $state(false); let input: HTMLInputElement; let directory: HTMLInputElement;
  async function dropped(event: DragEvent) {
    event.preventDefault(); dragging = false; if (disabled) return;
    const files: File[] = [];
    async function walk(entry: FileSystemEntry, prefix = ''): Promise<void> {
      if (entry.isFile) { const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)); Object.defineProperty(file, 'relativePath', { value: prefix + file.name }); files.push(file); }
      else { const reader = (entry as FileSystemDirectoryEntry).createReader(); for (;;) { const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject)); if (!entries.length) break; for (const child of entries) await walk(child, prefix + entry.name + '/'); } }
    }
    try { const entries = [...(event.dataTransfer?.items || [])].map(item => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => !!entry); if (entries.length) { for (const entry of entries) await walk(entry); onfiles(files); } else onfiles([...(event.dataTransfer?.files || [])]); } catch { onfiles([...(event.dataTransfer?.files || [])]); }
  }
</script>
<div class="dropzone" class:dragging role="region" aria-label={t("File upload drop area")} ondragover={(e) => { e.preventDefault(); if (!disabled) dragging = true; }} ondragleave={(e) => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) dragging = false; }} ondrop={dropped}>
  <span class="tile tile-lg"><Icon name="upload" size={26} /></span><h2>{t("Drop files or folders here")}</h2><p>{t("Large files upload in resumable chunks. You can pause and pick up where you left off.")}</p>
  <div class="cluster"><button class="btn-primary" type="button" {disabled} onclick={() => input.click()}><Icon name="plus" />{t("Choose files")}</button><button class="btn-quiet" type="button" {disabled} onclick={() => directory.click()}>{t("Choose folder")}</button></div>
  <input bind:this={input} type="file" multiple hidden onchange={() => { onfiles([...(input.files || [])]); input.value = ''; }} />
  <input bind:this={directory} type="file" webkitdirectory multiple hidden onchange={() => { onfiles([...(directory.files || [])]); directory.value = ''; }} />
</div>
