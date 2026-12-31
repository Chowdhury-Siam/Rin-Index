<script lang="ts">
  import BrandMark from '../../../ui/src/ui/BrandMark.svelte';
  import Icon from '../../../ui/src/ui/Icon.svelte';
  import Toast from './ui/Toast.svelte';
  import GoogleStep from './steps/GoogleStep.svelte';
  import DrivesStep from './steps/DrivesStep.svelte';
  import AppearanceStep from './steps/AppearanceStep.svelte';
  import AccessStep from './steps/AccessStep.svelte';
  import DownloadsStep from './steps/DownloadsStep.svelte';
  import DeployStep from './steps/DeployStep.svelte';
  import { ui, form, toggleTheme } from './lib/state.svelte';
  import { preload } from './lib/generate';
  import { onMount } from 'svelte';

  const version = __AMATERASU_VERSION__, source = __SOURCE_URL__;
  function startOver() {
    if (!confirm('Clear everything you entered on this page, including keys and passwords?')) return;
    ui.downloaded = true; location.replace(location.pathname);
  }
  onMount(preload);
  // Secrets are memory-only, so warn before a reload or close throws away a fresh refresh token.
  function leaving(event: BeforeUnloadEvent) { if (form.refreshToken && !ui.downloaded) { event.preventDefault(); event.returnValue = ''; } }
</script>
<svelte:window onbeforeunload={leaving} />
<a class="skip-link" href="#main">Skip to content</a>
<div class="shell generator-shell">
  <div class="canvas">
    <header class="topbar">
      <a class="topbar-brand" href="#main" aria-label="Rin Index generator, back to top" onclick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }}><BrandMark size={30} /><span class="brand-lockup"><strong>Rin</strong><span>Index generator</span></span></a>
      <div class="topbar-actions"><button class="btn-quiet start-over" type="button" onclick={startOver}><Icon name="refresh" size={16} /><span>Start over</span></button><span class="build-label">{version}</span><button class="btn-icon icon-chip" type="button" onclick={toggleTheme} aria-label={'Switch to ' + (ui.scheme === 'dark' ? 'light' : 'dark') + ' theme'}><Icon name={ui.scheme === 'dark' ? 'sun' : 'moon'} /></button></div>
    </header>
    <main id="main" tabindex="-1" class="dense">
      <div class="page generator-page">
        <GoogleStep />
        <DrivesStep />
        <AppearanceStep />
        <AccessStep />
        <DownloadsStep />
        <DeployStep />
        <footer class="generator-foot small muted">Rin Index {version}{#if source} · <a href={source} target="_blank" rel="noopener noreferrer">Source code</a>{/if} · <a href="/licenses/amaterasu.txt" target="_blank" rel="noreferrer">License</a> · Free and open source. Not affiliated with Google or Cloudflare.</footer>
      </div>
    </main>
  </div>
</div>
<Toast />
