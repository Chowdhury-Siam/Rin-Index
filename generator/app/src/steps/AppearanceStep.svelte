<script lang="ts">
  import Toggle from '../ui/Toggle.svelte';
  import { form } from '../lib/state.svelte';
  const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Match device' }] as const;
</script>
<section id="appearance" class="gen-section" aria-labelledby="appearance-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">3</span><div><h2 id="appearance-heading" tabindex="-1">Appearance</h2><p>Name your index, pick its look, and choose what each file row shows.</p></div></header>
  <section class="panel" aria-labelledby="look-title">
    <div class="panel-head"><h3 id="look-title" class="panel-title">Look</h3></div>
    <div class="panel-body">
      <div class="field"><label for="site-name">Site name</label><input id="site-name" bind:value={form.siteName} placeholder="Rin Index" /><p class="note small muted">Shown in the browser tab and on the sign-in page.</p></div>
      <div class="field"><span class="field-label" id="theme-label">Default theme</span>
        <div class="segmented" role="radiogroup" aria-labelledby="theme-label">{#each themes as theme (theme.value)}<button type="button" role="radio" aria-checked={form.theme === theme.value} onclick={() => form.theme = theme.value}>{theme.label}</button>{/each}</div>
        <p class="note small muted">Visitors can still switch with the sun and moon button.</p>
      </div>
    </div>
  </section>
  <section class="panel" aria-labelledby="show-title">
    <div class="panel-head"><h3 id="show-title" class="panel-title">What to show</h3></div>
    <div class="panel-body toggle-grid">
      <Toggle bind:checked={form.showSizes} title="File and folder sizes" text="Folder totals take extra Drive requests on big folders." />
      <Toggle bind:checked={form.showModified} title="Last modified dates" />
      <Toggle bind:checked={form.showQuota} title="Storage usage" text="How full the Google account is. Admins always see it." />
      <Toggle bind:checked={form.renderReadme} title="Show README.md under files" text="If a folder has a README.md, it appears below the file list." />
      <Toggle bind:checked={form.renderHead} title="Show HEAD.md above files" text="If a folder has a HEAD.md, it appears above the file list, like Google Drive Index." />
    </div>
  </section>
  <section class="panel" aria-labelledby="footer-title">
    <div class="panel-head"><h3 id="footer-title" class="panel-title">Footer</h3></div>
    <div class="panel-body">
      <Toggle bind:checked={form.hideFooter} title="Hide the footer" text="Removes the line at the bottom of every page." />
      {#if !form.hideFooter}
        <div class="form-row">
          <div class="field"><label for="footer-text">Company or site name</label><input id="footer-text" bind:value={form.footerText} placeholder="Acme Studio" maxlength="200" /></div>
          <div class="field"><label for="footer-link">Link for the name</label><input id="footer-link" bind:value={form.footerLink} placeholder="https://acme.example" spellcheck="false" /></div>
        </div>
        <div class="field"><label for="contact-link">Contact or “request access” link</label><input id="contact-link" bind:value={form.contactLink} placeholder="https://acme.example/contact or you@example.com" spellcheck="false" /><p class="note small muted">Shown in the footer and on the sign-in page of a private index.</p></div>
        <Toggle bind:checked={form.credit} title="Show “Powered by Rin Index”" />
      {/if}
    </div>
  </section>
</section>
