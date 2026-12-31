<script lang="ts">
  import {appState} from '../lib/stores.svelte';
  let { size = 32 }: { size?: number } = $props();
</script>

<img class="brand-mark" src={appState.config?.sitePreferences?.logo||"/brand/rin-index.png"} referrerpolicy="no-referrer" alt="" aria-hidden="true" width={size} height={size} />

<style>
  .brand-mark {
    display: block;
    flex: none;
  }
</style>
