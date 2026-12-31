<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import { toast } from '../lib/state.svelte';
  let { value, label, secret = false, multiline = false }: { value: string; label: string; secret?: boolean; multiline?: boolean } = $props();
  let copied = $state(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); copied = true; toast(label + ' copied.'); setTimeout(() => copied = false, 1800); }
    catch { toast('Copy failed. Select the value and copy it manually.', 'info'); }
  }
</script>
<div class="copy-field" class:copy-multiline={multiline && !secret}>
  {#if multiline && !secret}
    <textarea readonly rows="3" {value} aria-label={label} onclick={(e) => e.currentTarget.select()}></textarea>
  {:else}
    <input readonly type={secret ? 'password' : 'text'} {value} aria-label={label} onclick={(e) => e.currentTarget.select()} />
  {/if}
  <button class="btn-quiet" type="button" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? 'Copied' : 'Copy'}</button>
</div>
