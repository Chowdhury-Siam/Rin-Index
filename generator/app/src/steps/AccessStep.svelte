<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import SecretInput from '../ui/SecretInput.svelte';
  import CopyValue from '../ui/CopyValue.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import { form, newUser, workerOrigin, emailList } from '../lib/state.svelte';
  const sessions = [{ value: '0', label: '8 hours' }, { value: '1', label: '1 day' }, { value: '7', label: '1 week' }, { value: '30', label: '30 days' }];
  const callback = $derived(workerOrigin() ? workerOrigin() + '/api/auth/google/callback' : '');
  const accounts = $derived(form.users.filter(u => u.username.trim() && u.password).length);
</script>
<section id="access" class="gen-section" aria-labelledby="access-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">4</span><div><h2 id="access-heading" tabindex="-1">Access</h2><p>Choose who manages files and who can browse.</p></div></header>
  <section class="panel" aria-labelledby="admin-title">
    <div class="panel-head"><h3 id="admin-title" class="panel-title">Administrator</h3><span class="pill" data-tone={form.adminPass || (form.googleLogin && emailList(form.adminEmails).length) ? 'success' : undefined}><span class="dot"></span>{form.adminPass || (form.googleLogin && emailList(form.adminEmails).length) ? 'Sign-in on' : 'Sign-in off'}</span></div>
    <div class="panel-body form-row">
      <div class="field"><label for="admin-user">Username</label><input id="admin-user" bind:value={form.adminUser} autocomplete="off" spellcheck="false" /></div>
      <div class="field"><label for="admin-pass">Password</label><SecretInput id="admin-pass" label="admin password" bind:value={form.adminPass} generate /><p class="note small muted">Leave empty to turn password sign-in off.{form.access === 'drive' ? '' : ' With read-only access, admins can sign in but not change files.'}</p></div>
    </div>
  </section>
  <section class="panel" aria-labelledby="visibility-title">
    <div class="panel-head"><h3 id="visibility-title" class="panel-title">Visitors</h3><span class="pill"><span class="dot"></span>{form.private ? 'Private' : 'Public'}</span></div>
    <div class="panel-body">
      <Toggle bind:checked={form.private} title="Make the index private" text="Visitors sign in before they can see any files." />
      <Toggle bind:checked={form.folderPasswords} title="Folder passwords" text="Put a file named .password in any folder; its first line becomes that folder’s password, and it protects everything inside. The file itself is never shown." />
      {#if form.private}
        <div class="field">
          <span class="field-label">Visitor accounts</span>
          <div class="user-list">
            {#each form.users as user, i (user.key)}
              <div class="user-row">
                <input aria-label={'Username ' + (i + 1)} bind:value={user.username} placeholder="Username" autocomplete="off" spellcheck="false" />
                <SecretInput id={'user-pass-' + user.key} label={'password for ' + (user.username || 'visitor ' + (i + 1))} bind:value={user.password} generate />
                <button class="btn-icon danger-text" type="button" aria-label={'Remove ' + (user.username || 'visitor ' + (i + 1))} onclick={() => form.users = form.users.filter(u => u.key !== user.key)}><Icon name="trash" size={16} /></button>
              </div>
            {/each}
          </div>
          <div class="cluster"><button class="btn-quiet" type="button" onclick={() => form.users = [...form.users, newUser()]}><Icon name="plus" size={16} />Add visitor</button><span class="small muted numeric">{accounts} {accounts === 1 ? 'account' : 'accounts'}</span></div>
        </div>
        <Toggle bind:checked={form.protectLinks} title="Protect download links too" text="Direct file links also need a sign-in. Download managers can use the visitor username and password." />
      {/if}
      <div class="field"><span class="field-label" id="session-label">Stay signed in for</span>
        <div class="segmented" role="radiogroup" aria-labelledby="session-label">{#each sessions as option (option.value)}<button type="button" role="radio" aria-checked={form.sessionDays === option.value} onclick={() => form.sessionDays = option.value}>{option.label}</button>{/each}</div>
        <p class="note small muted">Applies to visitors and administrators.</p>
      </div>
    </div>
  </section>
  <section class="panel" aria-labelledby="google-login-title">
    <div class="panel-head"><h3 id="google-login-title" class="panel-title">Sign in with Google</h3></div>
    <div class="panel-body">
      <Toggle bind:checked={form.googleLogin} title="Let people sign in with their Google account" text="Adds a “Continue with Google” button. No passwords to share." />
      {#if form.googleLogin}
        {#if form.private}
          <div class="field"><label for="google-users">Who can browse</label><textarea id="google-users" rows="3" bind:value={form.googleUsers} placeholder={'friend@gmail.com\n@yourcompany.com'} spellcheck="false"></textarea><p class="note small muted">One per line: an email address, or <code>@domain.com</code> for everyone at that domain.</p></div>
        {/if}
        <div class="field"><label for="admin-emails">Administrators</label><textarea id="admin-emails" rows="2" bind:value={form.adminEmails} placeholder="you@gmail.com" spellcheck="false"></textarea><p class="note small muted">These Google accounts sign in as administrators{form.private ? ' and can always browse' : ''}.</p></div>
        {#if form.auth === 'service'}
          <div class="form-row">
            <div class="field"><label for="login-client">Sign-in client ID</label><input id="login-client" bind:value={form.loginClientId} placeholder="….apps.googleusercontent.com" spellcheck="false" autocomplete="off" /></div>
            <div class="field"><label for="login-secret">Sign-in client secret</label><SecretInput id="login-secret" label="sign-in client secret" bind:value={form.loginClientSecret} /></div>
          </div>
          <p class="small muted">A service account can’t sign people in, so create a Web application OAuth client for this (see step 1’s Google account guide).</p>
        {/if}
        <div class="field"><label for="worker-url">Your Worker’s address</label><input id="worker-url" bind:value={form.workerUrl} placeholder="my-index.yourname.workers.dev" spellcheck="false" /><p class="note small muted">Used only to show the redirect URI below. You can fill it in after deploying.</p></div>
        {#if callback}<div class="field"><span class="field-label">Add this redirect URI to the {form.auth === 'service' ? 'sign-in' : 'same'} OAuth client</span><CopyValue value={callback} label="Sign-in redirect URI" /></div>{/if}
      {/if}
    </div>
  </section>
</section>
