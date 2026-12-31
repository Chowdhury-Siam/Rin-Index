<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';
  let { title, description, icon = 'folder', children }: { title: string; description?: string; icon?: IconName; children?: Snippet } = $props();
</script>
<div class="empty"><span class="tile tile-lg"><Icon name={icon} size={24} /></span><h2>{title}</h2>{#if description}<p>{description}</p>{/if}{#if children}{@render children()}{/if}</div>
