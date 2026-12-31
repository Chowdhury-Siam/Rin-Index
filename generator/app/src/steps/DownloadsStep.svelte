<script lang="ts">
  import Toggle from '../ui/Toggle.svelte';
  import { form, downloadOrigin } from '../lib/state.svelte';
  const invalid = $derived(downloadOrigin() === 'invalid');
</script>
<section id="downloads" class="gen-section" aria-labelledby="downloads-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">5</span><div><h2 id="downloads-heading" tabindex="-1">Downloads &amp; advanced</h2><p>Optional. Skip this section if you’re not sure.</p></div></header>
  <section class="panel" aria-labelledby="media-title">
    <div class="panel-head"><h3 id="media-title" class="panel-title">Media</h3></div>
    <div class="panel-body toggle-grid">
      <Toggle bind:checked={form.videoDownload} title="Allow video downloads" text="When off, videos still play in the browser but have no download button." />
      <Toggle bind:checked={form.audioDownload} title="Allow audio downloads" text="When off, audio still plays in the browser but has no download button." />
    </div>
  </section>
  <section class="panel" aria-labelledby="domain-title">
    <div class="panel-head"><h3 id="domain-title" class="panel-title">Separate download domain</h3></div>
    <div class="panel-body">
      <div class="field"><label for="download-origin">Download address</label><input id="download-origin" bind:value={form.downloadOrigin} placeholder="dl.example.com (leave empty to download from the index itself)" spellcheck="false" aria-invalid={invalid} /><p class="note small muted">Spreads download traffic across a second Worker. Deploy this same <code>worker.js</code> to a second Worker at that address. Download buttons then use it, with signed links that expire (see “Download links last” below).</p></div>
      {#if invalid}<p class="feedback" data-tone="danger" role="alert">Use an https:// address, such as dl.example.com.</p>{/if}
    </div>
  </section>
  <section class="panel" aria-labelledby="gdi-title">
    <div class="panel-head"><h3 id="gdi-title" class="panel-title">Google Drive Index options</h3></div>
    <div class="panel-body">
      <p class="small muted">The same switches as the original Google Drive Index. The defaults suit most indexes.</p>
      <div class="form-row">
        <div class="field"><label for="page-size">Items per page</label><input id="page-size" type="number" min="10" max="1000" inputmode="numeric" bind:value={form.pageSize} /><p class="note small muted">More load as you scroll.</p></div>
        <div class="field"><label for="search-size">Search results per page</label><input id="search-size" type="number" min="10" max="1000" inputmode="numeric" bind:value={form.searchPageSize} /></div>
        <div class="field"><label for="link-days">Download links last (days)</label><input id="link-days" type="number" min="1" max="365" inputmode="numeric" bind:value={form.linkDays} /><p class="note small muted">For <code>/download.aspx</code> links.</p></div>
      </div>
      <div class="toggle-grid">
        <Toggle bind:checked={form.linkIpLock} title="Lock download links to one IP" text="A link only works from the network it was made for. Sharing it elsewhere fails." />
        <Toggle bind:checked={form.directLinkProtection} title="Block hotlinking" text="File links only work when opened from your index; other sites get a “Continue” page." />
        <Toggle bind:checked={form.corsDownloads} title="Let other websites fetch files" text="Adds Access-Control-Allow-Origin: * to downloads. Leave off unless a web app needs it." />
        {#if form.private}<Toggle bind:checked={form.anonymousLinks} title="Download links work without sign-in" text="Signed download links can be opened by anyone who has them, like Google Drive Index. Turn off to require a sign-in." />{/if}
      </div>
      <div class="form-row">
        <div class="field"><label for="blocked-regions">Block countries</label><input id="blocked-regions" bind:value={form.blockedRegions} placeholder="CN, RU" spellcheck="false" autocomplete="off" /><p class="note small muted">Two-letter codes, separated by commas.</p></div>
        <div class="field"><label for="blocked-asns">Block networks (ASN)</label><input id="blocked-asns" bind:value={form.blockedAsns} placeholder="13335" spellcheck="false" autocomplete="off" inputmode="numeric" /><p class="note small muted">For blocking a hosting provider or VPN network.</p></div>
      </div>
    </div>
  </section>
  <section class="panel" aria-labelledby="debug-title">
    <div class="panel-head"><h3 id="debug-title" class="panel-title">Troubleshooting</h3></div>
    <div class="panel-body">
      <Toggle bind:checked={form.debug} title="Debug mode" text="Writes error details to the Worker’s logs (Cloudflare dashboard → your Worker → Logs). Visitors never see them." />
    </div>
  </section>
</section>
