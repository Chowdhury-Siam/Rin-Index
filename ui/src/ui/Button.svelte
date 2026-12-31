<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  let { variant = 'quiet', children, class: className = '', ...props }: HTMLButtonAttributes & { variant?: 'primary' | 'quiet' | 'danger' | 'icon' | 'link'; children?: Snippet } = $props();
</script>
<button type="button" class="btn-{variant} {className}" {...props}>{#if children}{@render children()}{/if}</button>
