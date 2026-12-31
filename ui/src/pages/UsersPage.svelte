<script lang="ts">
  import { USER_PERMISSIONS, type UserPermission, type ManagedUser } from '../../../shared/types';
  import { api, message } from '../lib/api';
  import { appState, toast } from '../lib/stores.svelte';
  import Icon from '../ui/Icon.svelte';
  import Modal from '../ui/Modal.svelte';
  const labels: Record<UserPermission,string> = {upload:'Upload files',rename:'Rename files and folders',move:'Move files and folders',trash:'Move files and folders to trash',createFolder:'Create folders'};
  let users = $state<ManagedUser[]>([]), error = $state(''), loaded = $state(false), busy = $state(false);
  let editing = $state(false), chosen = $state<ManagedUser | null>(null), deleting = $state<ManagedUser | null>(null);
  let username = $state(''), password = $state(''), permissions = $state<UserPermission[]>([]), enabled = $state(true), formError = $state('');
  async function load() { error=''; try { users=(await api.users()).users; loaded=true; } catch(e) { error=message(e); } }
  $effect(() => { if (appState.config?.admin && appState.config.managedUsersEnabled) void load(); });
  function open(user: ManagedUser | null = null) { chosen=user;username=user?.username || '';password='';permissions=[...(user?.permissions || [])];enabled=user?.enabled ?? true;formError='';editing=true; }
  function close() { if (!busy) { editing=false;deleting=null;password=''; } }
  async function save() { if (busy) return; busy=true;formError='';try { await api.saveUser({username, ...(password ? {password} : {}),permissions,enabled},chosen?.id);editing=false;password='';await load();toast('User saved.'); } catch(e){formError=message(e);} finally{busy=false;} }
  async function remove() { if (!deleting || busy) return;busy=true;formError='';try { await api.deleteUser(deleting.id);deleting=null;await load();toast('User removed.'); } catch(e){formError=message(e);} finally{busy=false;} }
</script>
<div class="page">
  <header class="page-head spread"><div><h1>User management</h1><p>Create separate accounts and choose which file actions each user may perform.</p></div>{#if appState.config?.admin && appState.config.managedUsersEnabled}<button class="btn-primary" type="button" onclick={() => open()}><Icon name="plus" />New user</button>{/if}</header>
  {#if !appState.config?.admin}<section class="panel panel-pad"><p>Only the main administrator can manage accounts.</p><a class="btn btn-primary" href="/login">Administrator sign in</a></section>
  {:else if !appState.config.managedUsersEnabled}<section class="panel panel-pad"><h2>Enable user management</h2><p>Create a Cloudflare D1 database, add its ID as the GitHub repository secret CLOUDFLARE_USERS_DB_ID, and redeploy. See the README for setup.</p></section>
  {:else}
    <section class="panel panel-pad"><div class="spread"><h2>Custom users</h2><button class="btn-quiet" type="button" onclick={load}><Icon name="refresh" />Refresh</button></div>
    {#if error}<p class="feedback" data-tone="danger">{error}</p>{:else if !loaded}<p role="status">Loading users…</p>{:else if !users.length}<p class="muted">No custom users yet.</p>{/if}
    {#each users as user (user.id)}<div class="spread user-row"><div><strong>{user.username}</strong> <span class="pill">{user.enabled ? 'Enabled' : 'Disabled'}</span><p class="small muted">{user.permissions.map(p=>labels[p]).join(' · ') || 'Browse only'}</p></div><div class="cluster"><button class="btn-quiet" type="button" onclick={() => open(user)}><Icon name="pencil" />Edit</button><button class="btn-danger" type="button" onclick={() => {deleting=user;formError='';}}><Icon name="trash" />Remove</button></div></div>{/each}
    </section>
  {/if}
</div>
{#if editing}<Modal title={chosen ? 'Edit user' : 'Create user'} onclose={close}>
  <form id="managed-user-form" onsubmit={(e)=>{e.preventDefault();void save();}}>
    <label class="field"><span>Username</span><input bind:value={username} required minlength="3" maxlength="64" autocomplete="off" /></label>
    <label class="field"><span>{chosen ? 'New password (optional)' : 'Password'}</span><input type="password" bind:value={password} required={!chosen} minlength="12" maxlength="256" autocomplete="new-password" /></label>
    <fieldset class="permission-list"><legend>Permissions</legend>{#each USER_PERMISSIONS as permission}<label><input type="checkbox" checked={permissions.includes(permission)} onchange={(e)=> permissions=e.currentTarget.checked ? [...permissions,permission] : permissions.filter(p=>p!==permission)} />{labels[permission]}</label>{/each}<label><input type="checkbox" bind:checked={enabled} />Account enabled</label></fieldset>
    {#if formError}<p class="feedback" data-tone="danger">{formError}</p>{/if}
  </form>
  {#snippet actions()}<button type="button" class="btn-quiet" onclick={close} disabled={busy}>Cancel</button><button type="submit" form="managed-user-form" class="btn-primary" disabled={busy}>Save user</button>{/snippet}
</Modal>{/if}
{#if deleting}<Modal title="Remove user" onclose={close}><p>Remove {deleting.username} and revoke their sessions?</p>{#if formError}<p class="feedback" data-tone="danger">{formError}</p>{/if}{#snippet actions()}<button class="btn-quiet" type="button" onclick={close}>Cancel</button><button class="btn-danger" type="button" onclick={remove} disabled={busy}>Remove user</button>{/snippet}</Modal>{/if}
<style>
  .user-row { padding: 1rem 0; border-top: 1px solid var(--line); flex-wrap: wrap; }
  .user-row p { margin: .4rem 0 0; }
  .permission-list { display: grid; gap: .8rem; border: 0; padding: .75rem 0; margin: 0; }
  .permission-list label { display: flex; align-items: center; gap: .6rem; }
</style>
