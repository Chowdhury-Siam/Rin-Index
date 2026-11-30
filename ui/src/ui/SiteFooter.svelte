<script lang="ts">
  import { appState } from '../lib/stores.svelte';
  const footer = $derived(appState.config?.footer);
  const show = $derived(!!footer && !footer.hidden && (!!footer.text || !!footer.contact || footer.credit));
</script>
{#if show && footer}
  <footer class="site-footer small muted">
    {#if footer.text}{#if footer.link}<a href={footer.link} target="_blank" rel="noopener noreferrer">{footer.text}</a>{:else}<span>{footer.text}</span>{/if}{/if}
    {#if footer.contact}<a href={footer.contact} target="_blank" rel="noopener noreferrer">Contact</a>{/if}
    {#if footer.credit}<span>Powered by <a href="https://github.com/its-niloy/Amaterasu-Index" target="_blank" rel="noopener noreferrer">Amaterasu Index</a></span>{/if}
  </footer>
{/if}
