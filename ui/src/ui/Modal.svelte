<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { onMount } from 'svelte';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, onclose, children, actions, wide = false }: { title: string; onclose: () => void; children: Snippet; actions?: Snippet; wide?: boolean } = $props();
  let dialog: HTMLDialogElement;
  const id = $props.id();
  onMount(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)')?.focus();
    return () => { dialog.close(); previous?.focus(); };
  });
</script>
<dialog bind:this={dialog} class="dialog" class:dialog-wide={wide} aria-labelledby={id} oncancel={(e) => { e.preventDefault(); onclose(); }} onclick={(e) => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onclose(); } }}>
  <header class="dialog-head"><h2 id={id}>{title}</h2><button class="btn-icon" type="button" aria-label={t("Close dialog")} onclick={onclose}><Icon name="x" /></button></header>
  <div class="dialog-body">{@render children()}</div>
  {#if actions}<footer class="dialog-actions">{@render actions()}</footer>{/if}
</dialog>
