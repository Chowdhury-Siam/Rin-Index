<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import { randomSecret } from '../lib/google';
  let { value = $bindable(''), id, placeholder = '', generate = false, label }: { value: string; id: string; placeholder?: string; generate?: boolean; label: string } = $props();
  let shown = $state(false);
</script>
<div class="copy-field secret-input">
  <input {id} type={shown ? 'text' : 'password'} bind:value {placeholder} autocomplete="off" spellcheck="false" autocapitalize="off" />
  <button class="btn-icon" type="button" aria-label={(shown ? 'Hide ' : 'Show ') + label} aria-pressed={shown} title={shown ? 'Hide' : 'Show'} onclick={() => shown = !shown}><Icon name="eye" size={16} /></button>
  {#if generate}<button class="btn-quiet" type="button" onclick={() => { value = randomSecret(); shown = true; }}><Icon name="refresh" size={16} />Generate</button>{/if}
</div>
