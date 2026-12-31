<script lang="ts">
  import type { Snippet } from 'svelte';
  let { checked = $bindable(false), title, text = '', children }: { checked: boolean; title: string; text?: string; children?: Snippet } = $props();
</script>
<label class="check inset"><input type="checkbox" class="switch" bind:checked /><span><strong>{title}</strong>{#if text}<small>{text}</small>{/if}{#if children}{@render children()}{/if}</span></label>
