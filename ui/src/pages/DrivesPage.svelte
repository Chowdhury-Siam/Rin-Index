<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import Icon from '../ui/Icon.svelte';
  import { appState } from '../lib/stores.svelte';
  import { browseUrl, searchUrl } from '../lib/api';
  const drives = $derived(appState.config?.drives || []);
</script>
<!-- Google Drive Index's home page: every drive, each opening at /N:/. -->
<div class="page drives-page">
  <header class="page-head"><h1>{appState.config?.rootLabel || t("All drives")}</h1><p>{t("Choose a drive to browse.")}</p></header>
  <ul class="drive-grid" aria-label={t("Drives")}>
    {#each drives as drive, index (index)}
      <li><a class="panel drive-card" href={browseUrl('/', index)}><span class="tile tile-lg"><Icon name="drive" size={22} /></span><span class="drive-card-text"><strong class="truncate">{drive.name}</strong><span class="small muted numeric">/{index}:/</span></span><Icon name="chevron" size={18} class="drive-card-arrow" /></a></li>
    {/each}
  </ul>
  {#if drives.length}<p class="small muted">{t("Tip: search a drive from its page, or")} <a href={searchUrl('', 0)}>{t("search")} {drives[0].name}</a>.</p>{/if}
</div>
