<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import SecretInput from '../ui/SecretInput.svelte';
  import CopyValue from '../ui/CopyValue.svelte';
  import { form, toast, verified, credentialKey, serviceEmail } from '../lib/state.svelte';
  import { signIn, account, grantedAccess, redirectUri, parseServiceAccount, manualSignInUrl, manualSignInFinish, LOCALHOST, type Access } from '../lib/google';
  import { connect } from '../lib/connection';

  let busy = $state<'' | 'signin' | 'verify' | 'manual'>(''), error = $state(''), controller: AbortController | null = null, dragging = $state(false);
  // Manual sign-in redirects to http://localhost, so it works without trusting or registering this site's address.
  let method = $state<'popup' | 'manual'>('popup'), pasted = $state(''), opened = $state(false);
  async function openManual() {
    error = '';
    try { window.open(await manualSignInUrl(form.clientId.trim(), form.access), '_blank', 'noopener'); opened = true; }
    catch (e) { error = (e as Error).message; }
  }
  async function finishManual() {
    error = ''; busy = 'manual';
    try { const data = await manualSignInFinish(pasted, form.clientId.trim(), form.clientSecret.trim()); form.refreshToken = data.refresh_token; pasted = ''; opened = false; await confirm(data); toast('Connected to Google Drive.'); }
    catch (e) { error = (e as Error).message; }
    finally { busy = ''; }
  }
  const callback = redirectUri();
  const mismatch = $derived(verified() && form.auth === 'oauth' && form.access === 'drive' && form.granted === 'readonly');
  const keyError = $derived.by(() => { if (form.auth !== 'service' || !form.serviceJson.trim()) return ''; try { parseServiceAccount(form.serviceJson); return ''; } catch (e) { return (e as Error).message; } });

  async function confirm(data: Parameters<typeof grantedAccess>[0]) {
    const user = await account(data);
    form.account = user.emailAddress; form.granted = form.auth === 'service' ? form.access : grantedAccess(data); form.verifiedFor = credentialKey();
    if (form.granted === 'drive' && form.access === 'readonly') form.access = 'drive';
  }
  async function start() {
    error = ''; busy = 'signin'; controller = new AbortController();
    try {
      const data = await signIn(form.clientId.trim(), form.clientSecret.trim(), form.access, controller.signal);
      form.refreshToken = data.refresh_token;
      await confirm(data);
      toast('Connected to Google Drive.');
    } catch (e) { error = (e as Error).message; }
    finally { busy = ''; controller = null; }
  }
  async function verify() {
    error = ''; busy = 'verify';
    try { await confirm(await connect()); toast(form.auth === 'service' ? 'Service account works.' : 'Refresh token verified.'); }
    catch (e) { error = (e as Error).message; }
    finally { busy = ''; }
  }
  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 20_000) { error = 'That file is too large to be a service account key.'; return; }
    form.serviceJson = (await file.text()).trim(); error = '';
  }
  const choices: { value: Access; title: string; text: string }[] = [
    { value: 'readonly', title: 'Read-only', text: 'Visitors browse and download. Admins cannot change files.' },
    { value: 'drive', title: 'Full access', text: 'Admins can also upload, rename, move and delete files.' }
  ];
  const ready = $derived(form.auth === 'service' ? !!form.serviceJson.trim() && !keyError : !!form.clientId.trim() && !!form.clientSecret.trim());
</script>
<section id="google" class="gen-section" aria-labelledby="google-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">1</span><div><h2 id="google-heading" tabindex="-1">Connect Google Drive</h2><p>Choose how the index reaches your files. Most people use their own Google account.</p></div></header>
  <div class="segmented auth-switch" role="tablist" aria-label="Connection method">
    <button type="button" role="tab" aria-selected={form.auth === 'oauth'} onclick={() => { form.auth = 'oauth'; error = ''; }}>Google account</button>
    <button type="button" role="tab" aria-selected={form.auth === 'service'} onclick={() => { form.auth = 'service'; error = ''; }}>Service account</button>
  </div>
  <div class="split">
    <section class="panel" aria-labelledby="client-title">
      <div class="panel-head"><h3 id="client-title" class="panel-title">{form.auth === 'oauth' ? 'OAuth client' : 'Service account key'}</h3>{#if verified()}<span class="pill" data-tone="success"><span class="dot"></span>Connected</span>{/if}</div>
      <div class="panel-body">
        {#if form.auth === 'oauth'}
          <div class="form-row">
            <div class="field"><label for="client-id">Client ID</label><input id="client-id" bind:value={form.clientId} placeholder="….apps.googleusercontent.com" autocomplete="off" spellcheck="false" /></div>
            <div class="field"><label for="client-secret">Client secret</label><SecretInput id="client-secret" label="client secret" bind:value={form.clientSecret} placeholder="GOCSPX-…" /></div>
          </div>
        {:else}
          <div class="field">
            <label for="service-json">Key file (JSON)</label>
            <div class="dropzone-lite" class:dragging role="presentation" ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={() => dragging = false} ondrop={(e) => { e.preventDefault(); dragging = false; void readFile(e.dataTransfer?.files[0]); }}>
              <textarea id="service-json" rows="4" bind:value={form.serviceJson} placeholder={'Drop the .json key file here, or paste its contents\n{ "type": "service_account", … }'} spellcheck="false" autocomplete="off"></textarea>
              <label class="btn btn-quiet file-pick"><Icon name="upload" size={16} />Choose file<input type="file" accept="application/json,.json" class="visually-hidden" onchange={(e) => readFile(e.currentTarget.files?.[0])} /></label>
            </div>
          </div>
          {#if keyError}<p class="feedback" data-tone="danger" role="alert">{keyError}</p>{/if}
          {#if serviceEmail()}
            <div class="field"><span class="field-label">Share your drives with this address</span><CopyValue value={serviceEmail()} label="Service account email" /><p class="note small muted">In Google Drive, share each folder or shared drive with this email: Viewer for read-only, Content manager or Editor for full access.</p></div>
          {/if}
        {/if}
        <fieldset class="field choice-group">
          <legend class="field-label">Drive access</legend>
          <div class="choice-grid">{#each choices as choice (choice.value)}<label class="check inset"><input type="radio" name="access" value={choice.value} bind:group={form.access} /><span><strong>{choice.title}</strong><small>{choice.text}</small></span></label>{/each}</div>
        </fieldset>
        {#if form.auth === 'oauth'}
          <div class="segmented" role="tablist" aria-label="Sign-in method">
            <button type="button" role="tab" aria-selected={method === 'popup'} onclick={() => { method = 'popup'; error = ''; }}>One click</button>
            <button type="button" role="tab" aria-selected={method === 'manual'} onclick={() => { method = 'manual'; error = ''; }}>Copy and paste</button>
          </div>
          {#if method === 'popup'}
            <div class="cluster">
              <button class="btn-primary" type="button" disabled={!ready || !!busy} onclick={start}><Icon name="drive" size={16} />{busy === 'signin' ? 'Waiting for Google…' : verified() ? 'Sign in again' : 'Sign in with Google'}</button>
              {#if busy === 'signin'}<button class="btn-quiet" type="button" onclick={() => controller?.abort()}>Cancel</button>{/if}
              <span class="small muted">{ready ? 'Needs this page’s redirect URI on your client (see the guide).' : 'Enter the client ID and secret first.'}</span>
            </div>
          {:else}
            <ol class="guide-steps manual-steps">
              <li>Add <code>{LOCALHOST}</code> as a redirect URI on your client.</li>
              <li><button class="btn-quiet" type="button" disabled={!ready} onclick={openManual}><Icon name="link" size={16} />{opened ? 'Open Google sign-in again' : 'Open Google sign-in'}</button> Approve access. Google then opens a page that fails to load. That’s expected.</li>
              <li>Copy that page’s full address and paste it here:
                <div class="copy-field"><input bind:value={pasted} placeholder="http://localhost/?state=…&code=…" spellcheck="false" autocomplete="off" aria-label="Address after sign-in" /><button class="btn-primary" type="button" disabled={!pasted.trim() || !!busy} onclick={finishManual}>{busy === 'manual' ? 'Checking…' : 'Get refresh token'}</button></div>
              </li>
            </ol>
          {/if}
        {:else}
          <div class="cluster"><button class="btn-primary" type="button" disabled={!ready || !!busy} onclick={verify}><Icon name="check" size={16} />{busy === 'verify' ? 'Checking…' : 'Test the key'}</button></div>
        {/if}
        {#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p>{/if}
        {#if verified()}
          <p class="feedback" data-tone={mismatch ? 'warning' : 'success'} role="status">{mismatch ? `Connected as ${form.account}, but Google granted read-only access. Uploads stay off. Sign in again and allow full access.` : `Connected as ${form.account} with ${form.access === 'drive' && form.granted === 'drive' ? 'full' : 'read-only'} access.`}</p>
        {/if}
        {#if form.auth === 'oauth'}
          <div class="or-rule"><span>or use a refresh token you already have</span></div>
          <div class="field">
            <label for="refresh-token">Refresh token</label>
            <div class="copy-field"><div class="grow"><SecretInput id="refresh-token" label="refresh token" bind:value={form.refreshToken} placeholder="1//…" /></div><button class="btn-quiet" type="button" disabled={!ready || !form.refreshToken.trim() || !!busy} onclick={verify}><Icon name="check" size={16} />{busy === 'verify' ? 'Checking…' : 'Verify'}</button></div>
          </div>
        {/if}
      </div>
    </section>
    <aside class="panel panel-pad guide" aria-labelledby="guide-title">
      {#if form.auth === 'oauth'}
        <div class="client-guide-head">
          <h3 id="guide-title" class="panel-title">Create your OAuth client</h3>
          <p>New here? Follow these three steps in Google Cloud.</p>
        </div>
        <div class="client-guide-steps">
          <details class="disclosure client-guide-step" name="client-setup" open>
            <summary>1. Prepare a project</summary>
            <div class="disclosure-body">
              <p><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Create a Google Cloud project</a>, then enable the <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener noreferrer">Google Drive API</a>.</p>
            </div>
          </details>
          <details class="disclosure client-guide-step" name="client-setup">
            <summary>2. Set up consent</summary>
            <div class="disclosure-body">
              <p>Open <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener noreferrer">Google Auth Platform</a> and choose <strong>External</strong> users. Under <strong>Audience</strong>, select <strong>Publish app</strong>.</p>
              <p class="muted">Apps left in Testing have refresh tokens that expire after 7 days.</p>
            </div>
          </details>
          <details class="disclosure client-guide-step" name="client-setup">
            <summary>3. Get your credentials</summary>
            <div class="disclosure-body">
              <p>Under <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Clients</a>, create a <strong>Web application</strong>.</p>
              <div class="field">
                <span class="field-label">Authorized redirect URI</span>
                <p class="muted">For {method === 'popup' ? 'One click' : 'Copy and paste'} sign-in, add this address:</p>
                {#key method}<CopyValue value={method === 'popup' ? callback : LOCALHOST} label="Redirect URI" multiline />{/key}
              </div>
              <p class="muted">A new URI may take a few minutes to apply.</p>
            </div>
          </details>
        </div>
        <p class="client-guide-end">Then paste the client ID and secret into the form.</p>
      {:else}
        <h3 id="guide-title" class="panel-title">Create a service account</h3>
        <ol class="guide-steps">
          <li>In <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud Console</a>, create a project and enable the <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener noreferrer">Google Drive API</a>.</li>
          <li>Open <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener noreferrer">IAM &amp; Admin → Service Accounts</a> and create one. It needs no roles.</li>
          <li>Open it, go to <strong>Keys → Add key → Create new key → JSON</strong>, and drop the downloaded file here.</li>
          <li>Share each folder or shared drive with the service account’s email address.</li>
        </ol>
        <p class="small muted">Best for shared drives and teams: no personal sign-in, and the index sees exactly what you share.</p>
      {/if}
    </aside>
  </div>
</section>
