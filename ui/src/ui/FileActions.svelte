<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { tick } from 'svelte';
  import type { DriveFile } from '../../../shared/types';
  import { FOLDER_MIME } from '../../../shared/types';
  import Icon from './Icon.svelte';
  import { itemUrl, downloadUrl, canDownload, canWrite } from '../lib/api';
  import { toast, appState } from '../lib/stores.svelte';
  import { floating } from '../lib/floating';
  import { pop, shrink } from '../lib/motion';
  let { file, manageable = false, onmanage }: { file: DriveFile; manageable?: boolean; onmanage?: (action: 'rename' | 'move' | 'trash' | 'copy', file: DriveFile) => void } = $props();
  let open = $state(false), trigger = $state<HTMLButtonElement | null>(null), menu = $state<HTMLDivElement | null>(null), error = $state('');
  const id = $props.id();
  const folder = $derived(file.mimeType === FOLDER_MIME);
  const href = $derived(itemUrl(file));
  function close(restore = true) { open = false; if (restore) trigger?.focus(); }
  async function show() { error = ''; open = true; await tick(); menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(); }
  function manage(action: 'rename' | 'move' | 'trash' | 'copy') { close(); onmanage?.(action, file); }
  async function copy() { try { await navigator.clipboard.writeText(location.origin + href); toast('Link copied.'); close(); } catch { error = 'Copy this link manually:'; } }
  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') close();
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const items = [...menu!.querySelectorAll<HTMLElement>('[role="menuitem"]')]; const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  }
</script>
<svelte:window onresize={() => { if (window.innerWidth > 640) close(false); }} />
<span class="mobile-file-actions"><button bind:this={trigger} class="btn-icon" type="button" aria-label={t("More actions for ") + file.name} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onclick={() => open ? close() : show()} onkeydown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); void show(); } }}><Icon name="more" size={18} /></button></span>
{#if open}
  <div bind:this={menu} {id} class="file-menu" role="menu" tabindex="-1" aria-label={t("Actions for ") + file.name} onkeydown={keys} use:floating={{ anchor: trigger, align: 'end', onclose: () => close(false) }} in:pop out:shrink>
    <p class="truncate">{file.name}</p>
    <a role="menuitem" tabindex="-1" href={href} onclick={() => close(false)}><Icon name={folder ? 'folder' : 'eye'} size={18} />{folder ? t("Open folder") : t("Preview file")}</a>
    {#if canDownload(file, appState.config)}<a role="menuitem" tabindex="-1" href={downloadUrl(file)} download onclick={() => close()}><Icon name="download" size={18} />{t("Download")}</a>{/if}
    <button role="menuitem" tabindex="-1" type="button" onclick={copy}><Icon name="copy" size={18} />{t("Copy share link")}</button>
    {#if manageable && onmanage}
      <div class="menu-divider"></div>
      {#if canWrite(appState.config, 'rename') && file.capabilities?.canRename !== false}<button role="menuitem" tabindex="-1" type="button" onclick={() => manage('rename')}><Icon name="pencil" size={18} />{t("Rename")}</button>{/if}
      {#if canWrite(appState.config,'copy')}<button role="menuitem" tabindex="-1" type="button" onclick={()=>manage('copy')}><Icon name="copy" size={18}/>{t("Copy item")}</button>{/if}{#if canWrite(appState.config, 'move')}<button role="menuitem" tabindex="-1" type="button" onclick={() => manage('move')}><Icon name="move" size={18} />{t("Move")}</button>{/if}
      {#if canWrite(appState.config, 'trash')}<button role="menuitem" tabindex="-1" type="button" class="danger-text" onclick={() => manage('trash')}><Icon name="trash" size={18} />{t("Move to trash")}</button>{/if}
    {/if}
    {#if error}<label class="field menu-error"><span>{t(error)}</span><input readonly value={location.origin + href} onclick={(event) => event.currentTarget.select()} /></label>{/if}
  </div>
{/if}
<style>
  .mobile-file-actions { display: none; }
  .mobile-file-actions > button { background: transparent; border-color: transparent; box-shadow: none; }
  .mobile-file-actions > button:hover { background: var(--hover); }
  .file-menu { z-index: var(--layer-popover); width: 16rem; padding: var(--space-1); overflow-y: auto; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface-float); box-shadow: var(--shadow-float); }
  .file-menu > p { color: var(--text-muted); font-size: var(--text-xs); padding: var(--space-3); margin: 0; }
  .file-menu > a, .file-menu > button { display: flex; align-items: center; justify-content: flex-start; gap: var(--space-3); width: 100%; min-height: 2.75rem; padding: var(--space-2) var(--space-3); border: 0; box-shadow: none; border-radius: var(--radius-sm); background: transparent; text-align: left; text-decoration: none; font-size: var(--text-small); }
  .file-menu > :is(a, button):hover, .file-menu > :is(a, button):focus-visible { background: var(--selected); }
  .menu-divider { border-top: 1px solid var(--line); margin: var(--space-1); }
  .menu-error { padding: var(--space-3); }
  @media (max-width: 40rem) { .mobile-file-actions { display: block; } }
</style>
