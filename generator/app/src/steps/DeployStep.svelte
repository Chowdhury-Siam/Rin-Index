<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import CopyValue from '../ui/CopyValue.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import { form, ui, blocker, verified, toast, emailList, downloadOrigin } from '../lib/state.svelte';
  import { generate, download, settings } from '../lib/generate';

  let busy = $state(false), error = $state(''), size = $state(0);
  const reason = $derived(blocker('deploy'));
  const secrets = $derived(reason ? {} : settings().secrets);
  const sessionLabel: Record<string, string> = { '0': '8 hours', '1': '1 day', '7': '1 week', '30': '30 days' };

  async function build(action: 'download' | 'copy') {
    busy = true; error = '';
    try {
      const code = await generate();
      size = new Blob([code]).size;
      if (action === 'download') { download(code); toast('worker.js downloaded.'); }
      else { await navigator.clipboard.writeText(code); toast('Worker code copied.'); }
      ui.downloaded = true;
    } catch (e) { error = (e as Error).message || 'Could not create the Worker code.'; }
    finally { busy = false; }
  }
  const drives = $derived(form.drives.map(d => d.name.trim() || d.checked || d.input.trim()).filter(Boolean).join(', '));
  const signIns = $derived([
    form.private && form.users.some(u => u.username.trim() && u.password) ? `${form.users.filter(u => u.username.trim() && u.password).length} visitor password${form.users.filter(u => u.username.trim() && u.password).length === 1 ? '' : 's'}` : '',
    form.googleLogin ? 'Google sign-in' : ''
  ].filter(Boolean).join(' and '));
</script>
<section id="deploy" class="gen-section" aria-labelledby="deploy-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">6</span><div><h2 id="deploy-heading" tabindex="-1">Generate &amp; deploy</h2><p>Download one <code>worker.js</code> and paste it into a Cloudflare Worker.</p></div></header>
  {#if reason}<p class="feedback" data-tone="warning" role="status">{reason} Finish the sections above first.</p>{/if}
  <div class="split">
    <section class="panel" aria-labelledby="summary-title">
      <div class="panel-head"><h3 id="summary-title" class="panel-title">Your Worker</h3>{#if size}<span class="pill numeric">{Math.round(size / 1024)} KiB</span>{/if}</div>
      <div class="panel-body">
        <dl class="kv">
          <div><dt>Site name</dt><dd>{form.siteName.trim() || 'Rin Index'}</dd></div>
          <div><dt>Connection</dt><dd>{form.auth === 'service' ? 'Service account' : 'Google account'}{verified() ? ' · ' + form.account : ' · not tested'}</dd></div>
          <div><dt>Drives</dt><dd>{drives || 'None yet'}{form.searchAll ? ' · search everywhere' : ''}</dd></div>
          <div><dt>Access</dt><dd>{form.access === 'drive' ? 'Full: admins can upload and manage' : 'Read-only'}</dd></div>
          <div><dt>Admin sign-in</dt><dd>{[form.adminPass ? 'password' : '', form.googleLogin && emailList(form.adminEmails).length ? 'Google' : ''].filter(Boolean).join(' and ') || 'Off'}</dd></div>
          <div><dt>Visitors</dt><dd>{form.private ? 'Private · ' + (signIns || 'no sign-in yet') + (form.protectLinks ? ' · links protected' : '') : 'Public'}</dd></div>
          <div><dt>Session</dt><dd>{sessionLabel[form.sessionDays]}</dd></div>
          <div><dt>Theme</dt><dd>{form.theme === 'system' ? 'Match device' : form.theme === 'light' ? 'Light' : 'Dark'}</dd></div>
          {#if downloadOrigin() && downloadOrigin() !== 'invalid'}<div><dt>Downloads</dt><dd>{downloadOrigin()}</dd></div>{/if}
        </dl>
        <Toggle bind:checked={form.embed} title="Include credentials in the code" text="Easiest: paste and deploy. Turn this off to keep secrets out of the file and add them in Cloudflare instead." />
        {#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p>{/if}
        <div class="cluster">
          <button class="btn-primary" type="button" disabled={!!reason || busy} onclick={() => build('download')}><Icon name="download" size={16} />{busy ? 'Preparing…' : 'Download worker.js'}</button>
          <button class="btn-quiet" type="button" disabled={!!reason || busy} onclick={() => build('copy')}><Icon name="copy" size={16} />Copy code</button>
        </div>
        {#if form.embed}<p class="feedback" data-tone="warning">This file holds your Google credentials{form.adminPass || form.private ? ' and passwords' : ''}. Anyone with it can read your Drive. Don’t share it or commit it to a public repository.</p>{/if}
      </div>
    </section>
    <aside class="panel panel-pad guide" aria-labelledby="deploy-title">
      <h3 id="deploy-title" class="panel-title">Deploy on Cloudflare</h3>
      <ol class="guide-steps">
        <li>Open the <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages/create" target="_blank" rel="noopener noreferrer">Cloudflare dashboard</a> and go to <strong>Workers &amp; Pages → Create → Start with Hello World</strong>. Name the Worker, then <strong>Deploy</strong>.</li>
        <li>Choose <strong>Edit code</strong>, select everything in <code>worker.js</code>, and replace it with your generated code.</li>
        {#if !form.embed}<li>Under <strong>Settings → Variables and Secrets</strong>, add each value listed below as a <strong>Secret</strong>.</li>{/if}
        <li>Choose <strong>Deploy</strong>. Your index is live at the <code>workers.dev</code> address shown.</li>
        {#if form.googleLogin}<li>Add <code>https://&lt;your Worker address&gt;/api/auth/google/callback</code> as a redirect URI on the {form.auth === 'service' ? 'sign-in' : ''} OAuth client.</li>{/if}
        {#if downloadOrigin() && downloadOrigin() !== 'invalid'}<li>Repeat steps 1 to 3 for a second Worker, and connect it to <code>{downloadOrigin().replace('https://', '')}</code> under <strong>Settings → Domains &amp; Routes</strong>.</li>{/if}
      </ol>
      <p class="small muted">To change settings later, edit <code>AMATERASU_CONFIG</code> at the top of <code>worker.js</code> and deploy again. Values in Variables and Secrets override the ones in the code.</p>
    </aside>
  </div>
  {#if !form.embed && !reason}
    <section class="panel" aria-labelledby="secrets-title">
      <div class="panel-head"><h3 id="secrets-title" class="panel-title">Secrets to add in Cloudflare</h3></div>
      <div class="panel-body secret-list">
        {#each Object.entries(secrets) as [name, value] (name)}
          <div class="field"><span class="field-label"><code>{name}</code></span>{#if value}<CopyValue {value} label={name} secret />{:else}<p class="small muted">Not set in this generator. Add your own value in Cloudflare.</p>{/if}</div>
        {/each}
      </div>
    </section>
  {/if}
</section>
