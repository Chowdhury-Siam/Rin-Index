<script lang="ts">
  import Icon from './Icon.svelte';
  import { toast } from '../lib/stores.svelte';
  let { value, label = 'Copy link', compact = false }: { value: string; label?: string; compact?: boolean } = $props();
  let error = $state(''); let copied = $state(false);
  async function copy() { try { await navigator.clipboard.writeText(value); copied = true; toast('Link copied.'); error = ''; setTimeout(() => copied = false, 1800); } catch { error = 'Copy failed. Select and copy the link manually.'; } }
</script>
<button type="button" class={compact ? 'btn-icon' : 'btn-quiet'} aria-label={label} title={label} onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={16} />{#if !compact}<span class="action-label">{copied ? 'Copied' : label}</span>{/if}</button>
{#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p><input class="copy-field" readonly value={value} aria-label="Link to copy" onclick={(e) => e.currentTarget.select()} />{/if}
