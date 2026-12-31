<script lang="ts">
  import {t} from '../lib/i18n.svelte';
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
  let changing=$state(false),oldPassword=$state(''),newPassword=$state('');
  async function changePassword(){busy=true;error='';try{await api.changePassword(oldPassword,newPassword);await refreshConfig();changing=false;oldPassword='';newPassword='';toast('Password changed. Sign in again.');}catch(e){error=message(e);}finally{busy=false;}}
  const viewerName = $derived(config?.viewer?.replace(/^google:/, '') || '');
</script>
<div class="login-wrap"><section class="panel login-card">
  <BrandMark size={48} />
  {#if config?.admin}
    <div class="page-head"><h1>{t("Administrator session")}</h1><p>{t("You’re signed in. Manage files and uploads within this Drive index.")}</p></div>
    {#if error}<p class="feedback" data-tone="danger" role="alert">{t(error)}</p>{/if}
    <p class="feedback"><Icon name="check" />{t("Administrator access is active.")}</p>
    {#if config.readOnly}<p class="feedback" data-tone="warning">{t("This connection has read-only access. Upload and management controls are disabled.")}</p>{/if}
    <a class="btn btn-primary" href="/">{t("Browse files")}</a><a class="btn btn-quiet" href="/users">{t("User management")}</a><button class="btn-quiet" type="button" onclick={logout} disabled={busy}><Icon name="logout" />{busy ? t("Signing out…") : t("Sign out")}</button>
  {:else if viewerName && mode === 'viewer'}
    <div class="page-head"><h1>{t("You’re signed in")}</h1><p>{t("Signed in as")} <strong>{viewerName}</strong>.</p></div>
    {#if config?.memberPolicy}<button class="btn-quiet" type="button" onclick={()=>changing=!changing}>{t("Change password")}</button>{/if}
    {#if changing}<form onsubmit={(e)=>{e.preventDefault();void changePassword();}}><label class="field"><span>{t("Current password")}</span><input type="password" autocomplete="current-password" bind:value={oldPassword} required/></label><label class="field"><span>{t("New password")}</span><input type="password" minlength="12" autocomplete="new-password" bind:value={newPassword} required/></label><button class="btn-primary" type="submit" disabled={busy}>{t("Save password")}</button></form>{/if}
    {#if error}<p class="feedback" data-tone="danger">{t(error)}</p>{/if}
    <a class="btn btn-primary" href="/">{t("Browse files")}</a>
    <button class="btn-quiet" type="button" onclick={logout} disabled={busy}><Icon name="logout" />{busy ? t("Signing out…") : t("Sign out")}</button>
    {#if config?.adminEnabled}<button class="btn-link" type="button" onclick={() => { mode = 'admin'; error = ''; }}>{t("Administrator sign in")}</button>{/if}
  {:else}
    <div class="page-head">
      <h1>{mode === 'admin' ? t("Admin sign in") : t("Sign in to ") + (config?.siteName || t("this index"))}</h1>
      <p>{mode === 'admin' ? t("Sign in to upload files and manage your Drive index.") : config?.public ? t("Sign in with your assigned account.") : t("This index is private. Sign in to browse and download files.")}</p>
    </div>
    {#if error}<p class="feedback" data-tone="danger" role="alert">{t(error)}</p>{/if}
    {#if googleButton}<a class="btn btn-primary google-signin" href={googleHref}><Icon name="shield" size={16} />{t("Continue with Google")}</a>{/if}
    {#if googleButton && passwordForm}<div class="or-divider small muted"><span>{t("or use a password")}</span></div>{/if}
    {#if passwordForm}
      <form onsubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label class="field"><span>{t("Username")}</span><input autocomplete="username" bind:value={username} required disabled={busy} /></label>
        <label class="field"><span>{t("Password")}</span><input type="password" autocomplete="current-password" bind:value={password} required disabled={busy} /></label>
        <button class={googleButton ? 'btn-quiet' : 'btn-primary'} type="submit" disabled={busy}>{busy ? t("Signing in…") : t("Sign in")}<Icon name="chevron" size={16} /></button>
      </form>
    {/if}
    {#if mode === 'admin' && !config?.adminEnabled}<p class="feedback" data-tone="warning">{t("Admin access has not been enabled for this index.")}</p>{/if}
    {#if mode === 'viewer' && !passwordForm && !googleButton}<p class="feedback" data-tone="warning">{t("No sign-in method is set up for this index. Contact its owner.")}</p>{/if}
    <div class="login-links small">
      {#if mode === 'viewer' && config?.footer.contact}<a href={config.footer.contact} target="_blank" rel="noopener noreferrer">{t("Request access")}</a>{/if}
      {#if mode === 'viewer' && config?.adminEnabled}<button class="btn-link" type="button" onclick={() => { mode = 'admin'; error = ''; }}>{t("Administrator sign in")}</button>{/if}
      {#if mode === 'admin' && (gate || config?.signInRequired || config?.managedUsersEnabled)}<button class="btn-link" type="button" onclick={() => { mode = 'viewer'; error = ''; }}>{t("User sign in")}</button>{/if}
      {#if mode === 'admin' && !config?.signInRequired}<span class="muted">{t("Browsing and downloads are available without signing in.")}</span>{/if}
    </div>
  {/if}
</section></div>
