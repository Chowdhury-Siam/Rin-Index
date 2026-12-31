<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { appState } from '../lib/stores.svelte';
  const footer = $derived(appState.config?.footer);
  const show = $derived(!!footer && !footer.hidden && (!!footer.text || !!footer.contact || footer.credit));
</script>
{#if show && footer}
  <footer class="site-footer small muted">
    {#if footer.text}{#if footer.link}<a href={footer.link} target="_blank" rel="noopener noreferrer">{footer.text}</a>{:else}<span>{footer.text}</span>{/if}{/if}
    {#if footer.contact}<a href={footer.contact} target="_blank" rel="noopener noreferrer">{t("Contact")}</a>{/if}
    {#if footer.credit}<span>{t("Powered by Rin Index")}</span>{/if}
  </footer>
{/if}
