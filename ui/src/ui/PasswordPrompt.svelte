<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import Icon from './Icon.svelte';
  import { api, message } from '../lib/api';
  import { toast } from '../lib/stores.svelte';
  /** The folder to unlock (a `/path/` inside the current drive) and what to do once it opens. */
  let { path, onunlock }: { path: string; onunlock: () => void } = $props();
  let password = $state(''), busy = $state(false), error = $state('');
  async function unlock() {
    busy = true; error = '';
    try { await api.unlock(path, password); password = ''; toast('Folder unlocked.'); onunlock(); }
    catch (e) { error = message(e); }
    finally { busy = false; }
  }
</script>
<!-- Google Drive Index folder passwords: a `.password` file in the folder (or a parent) protects it. -->
<section class="panel login-card password-card" aria-labelledby="password-title">
  <span class="tile tile-lg"><Icon name="shield" size={22} /></span>
  <div class="page-head"><h2 id="password-title">{t("This folder is protected")}</h2><p>{t("Enter its password to see what’s inside. You’ll stay unlocked on this device.")}</p></div>
  {#if error}<p class="feedback" data-tone="danger" role="alert">{t(error)}</p>{/if}
  <form onsubmit={(e) => { e.preventDefault(); void unlock(); }}>
    <label class="field"><span>{t("Folder password")}</span><input type="password" autocomplete="current-password" bind:value={password} required disabled={busy} /></label>
    <button class="btn-primary" type="submit" disabled={busy || !password}>{busy ? t("Checking…") : t("Unlock")}<Icon name="chevron" size={16} /></button>
  </form>
</section>
