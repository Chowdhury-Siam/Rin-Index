<script lang="ts">
  import BrandMark from '../ui/BrandMark.svelte';
  import Icon from '../ui/Icon.svelte';
  import { api, message } from '../lib/api';
  import { appState, refreshConfig, navigate, toast, endSession, invalidateDirectory } from '../lib/stores.svelte';
  let { gate = false }: { gate?: boolean } = $props();
  let username = $state(''), password = $state(''), error = $state(new URLSearchParams(location.search).get('error') || ''), busy = $state(false);
  const config = $derived(appState.config);
  // Visitors who must sign in see the viewer form first; administrators can switch to theirs.
  // svelte-ignore state_referenced_locally
  let mode = $state<'viewer' | 'admin'>(gate || appState.config?.viewer || appState.config?.managedUsersEnabled ? 'viewer' : 'admin');
  const returnTo = () => { const params = new URLSearchParams(location.search); params.delete('error'); const query = params.toString(); return location.pathname === '/login' ? '/' : location.pathname + (query ? '?' + query : ''); };
  const googleHref = $derived('/api/auth/google?to=' + encodeURIComponent(returnTo()));
  async function submit() {
    busy = true; error = '';
    try {
      if (mode === 'admin') await api.login(username, password);
      else await api.viewerLogin(username, password);
      password = '';
      const session = await refreshConfig();
      if (!session) throw new Error(appState.configError || 'Could not confirm your session. Try signing in again.');
      if (mode === 'admin' ? !session.admin : !session.viewer) throw new Error('Your sign-in cookie was not accepted. Allow cookies for this site and sign in again using its HTTPS address.');
      invalidateDirectory();
      toast(mode === 'admin' ? 'Signed in as administrator.' : 'Signed in.');
      if (location.pathname === '/login') navigate('/'); else history.replaceState(null, '', returnTo());
    } catch (e) { error = message(e); } finally { busy = false; }
  }
  async function logout() { busy = true; error = ''; try { await endSession(); toast('Signed out.'); } catch (e) { error = message(e); } finally { busy = false; } }
  const passwordForm = $derived(mode === 'admin' ? !!config?.adminPassword : !!config?.signIn.password);
  const googleButton = $derived(mode === 'admin' ? !!config?.signIn.adminGoogle : !!config?.signIn.google);
  const viewerName = $derived(config?.viewer?.replace(/^google:/, '') || '');
</script>
<div class="login-wrap"><section class="panel login-card">
  <BrandMark size={48} />
  {#if config?.admin}
    <div class="page-head"><h1>Administrator session</h1><p>You’re signed in. Manage files and uploads within this Drive index.</p></div>
    {#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p>{/if}
    <p class="feedback"><Icon name="check" />Administrator access is active.</p>
    {#if config.readOnly}<p class="feedback" data-tone="warning">This connection has read-only access. Upload and management controls are disabled.</p>{/if}
    <a class="btn btn-primary" href="/">Browse files</a><a class="btn btn-quiet" href="/users">User management</a><button class="btn-quiet" type="button" onclick={logout} disabled={busy}><Icon name="logout" />{busy ? 'Signing out…' : 'Sign out'}</button>
  {:else if viewerName && mode === 'viewer'}
    <div class="page-head"><h1>You’re signed in</h1><p>Signed in as <strong>{viewerName}</strong>.</p></div>
    <a class="btn btn-primary" href="/">Browse files</a>
    <button class="btn-quiet" type="button" onclick={logout} disabled={busy}><Icon name="logout" />{busy ? 'Signing out…' : 'Sign out'}</button>
    {#if config?.adminEnabled}<button class="btn-link" type="button" onclick={() => { mode = 'admin'; error = ''; }}>Administrator sign in</button>{/if}
  {:else}
    <div class="page-head">
      <h1>{mode === 'admin' ? 'Admin sign in' : 'Sign in to ' + (config?.siteName || 'this index')}</h1>
      <p>{mode === 'admin' ? 'Sign in to upload files and manage your Drive index.' : config?.public ? 'Sign in with your assigned account.' : 'This index is private. Sign in to browse and download files.'}</p>
    </div>
    {#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p>{/if}
    {#if googleButton}<a class="btn btn-primary google-signin" href={googleHref}><Icon name="shield" size={16} />Continue with Google</a>{/if}
    {#if googleButton && passwordForm}<div class="or-divider small muted"><span>or use a password</span></div>{/if}
    {#if passwordForm}
      <form onsubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label class="field"><span>Username</span><input autocomplete="username" bind:value={username} required disabled={busy} /></label>
        <label class="field"><span>Password</span><input type="password" autocomplete="current-password" bind:value={password} required disabled={busy} /></label>
        <button class={googleButton ? 'btn-quiet' : 'btn-primary'} type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<Icon name="chevron" size={16} /></button>
      </form>
    {/if}
    {#if mode === 'admin' && !config?.adminEnabled}<p class="feedback" data-tone="warning">Admin access has not been enabled for this index.</p>{/if}
    {#if mode === 'viewer' && !passwordForm && !googleButton}<p class="feedback" data-tone="warning">No sign-in method is set up for this index. Contact its owner.</p>{/if}
    <div class="login-links small">
      {#if mode === 'viewer' && config?.footer.contact}<a href={config.footer.contact} target="_blank" rel="noopener noreferrer">Request access</a>{/if}
      {#if mode === 'viewer' && config?.adminEnabled}<button class="btn-link" type="button" onclick={() => { mode = 'admin'; error = ''; }}>Administrator sign in</button>{/if}
      {#if mode === 'admin' && (gate || config?.signInRequired || config?.managedUsersEnabled)}<button class="btn-link" type="button" onclick={() => { mode = 'viewer'; error = ''; }}>User sign in</button>{/if}
      {#if mode === 'admin' && !config?.signInRequired}<span class="muted">Browsing and downloads are available without signing in.</span>{/if}
    </div>
  {/if}
</section></div>
