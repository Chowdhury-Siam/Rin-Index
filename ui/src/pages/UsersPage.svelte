<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { USER_PERMISSIONS, type UserPermission, type ManagedUser } from '../../../shared/types';
  import { api, message } from '../lib/api';
  import { appState, toast } from '../lib/stores.svelte';
  import {bytes} from '../lib/format';
  import Icon from '../ui/Icon.svelte';
  import Modal from '../ui/Modal.svelte';
  const labels: Record<UserPermission,string> = {upload:'Upload files',rename:'Rename files and folders',move:'Move files and folders',trash:'Move files and folders to trash',createFolder:'Create folders',copy:'Copy files'};
  let users = $state<ManagedUser[]>([]), error = $state(''), loaded = $state(false), busy = $state(false);
  let editing = $state(false), chosen = $state<ManagedUser | null>(null), deleting = $state<ManagedUser | null>(null);
  let username = $state(''), password = $state(''), permissions = $state<UserPermission[]>([]), enabled = $state(true), formError = $state('');
  let expires=$state(''),driveIds=$state(''),folderIds=$state(''),maxMiB=$state(0),dailyMiB=$state(0),storageMiB=$state(0),restrictRead=$state(false);
  let sessions=$state<{expires:number}[]|null>(null),sessionUser=$state<ManagedUser|null>(null);
  async function inspect(user:ManagedUser){try{sessionUser=user;sessions=(await api.userSessions(user.id)).sessions;}catch(e){error=message(e);}}
  async function revoke(){if(!sessionUser)return;try{await api.revokeSessions(sessionUser.id);sessions=[];toast('Sessions revoked.');}catch(e){error=message(e);}}
  const parts=(s:string)=>s.split(',').map(x=>x.trim()).filter(Boolean);
  async function load() { error=''; try { users=(await api.users()).users; loaded=true; } catch(e) { error=message(e); } }
  $effect(() => { if (appState.config?.admin && appState.config.managedUsersEnabled) void load(); });
  function open(user: ManagedUser | null = null) { chosen=user;username=user?.username || '';password='';permissions=[...(user?.permissions || [])];enabled=user?.enabled ?? true;formError='';expires=user?.policy?.expires?new Date(user.policy.expires).toISOString().slice(0,10):'';driveIds=user?.policy?.driveIds.join(',')||'';folderIds=user?.policy?.folderIds.join(',')||'';maxMiB=(user?.policy?.maxFileBytes||0)/1048576;dailyMiB=(user?.policy?.dailyBytes||0)/1048576;storageMiB=(user?.policy?.storageBytes||0)/1048576;restrictRead=user?.policy?.restrictRead||false;editing=true; }
  function close() { if (!busy) { editing=false;deleting=null;password=''; } }
  async function save() { if (busy) return; busy=true;formError='';try { await api.saveUser({username, ...(password ? {password} : {}),permissions,enabled,policy:{expires:expires?Date.parse(expires+'T23:59:59Z'):0,driveIds:parts(driveIds),folderIds:parts(folderIds),maxFileBytes:Math.floor((maxMiB||0)*1048576),dailyBytes:Math.floor((dailyMiB||0)*1048576),storageBytes:Math.floor((storageMiB||0)*1048576),restrictRead}},chosen?.id);editing=false;password='';await load();toast('User saved.'); } catch(e){formError=message(e);} finally{busy=false;} }
  async function reconcile(user:ManagedUser){busy=true;error='';try{let after:string|null='',pendingAfter:string|null='',unresolved=0;do{const r=await api.reconcileStorage(user.id,after,pendingAfter);after=r.next;pendingAfter=r.pendingNext;unresolved+=r.unresolved;}while(after!==null||pendingAfter!==null);await load();toast(unresolved?'Storage checked; some items could not be verified.':'Storage reconciled.');}catch(e){error=message(e);}finally{busy=false;}}
  async function remove() { if (!deleting || busy) return;busy=true;formError='';try { await api.deleteUser(deleting.id);deleting=null;await load();toast('User removed.'); } catch(e){formError=message(e);} finally{busy=false;} }
</script>
<div class="page">
  <header class="page-head spread"><div><h1>{t("User management")}</h1><p>{t("Create separate accounts and choose which file actions each user may perform.")}</p></div>{#if appState.config?.admin && appState.config.managedUsersEnabled}<button class="btn-primary" type="button" onclick={() => open()}><Icon name="plus" />{t("New user")}</button>{/if}</header>
  {#if !appState.config?.admin}<section class="panel panel-pad"><p>{t("Only the main administrator can manage accounts.")}</p><a class="btn btn-primary" href="/login">{t("Administrator sign in")}</a></section>
  {:else if !appState.config.managedUsersEnabled}<section class="panel panel-pad"><h2>{t("Enable user management")}</h2><p>{t("Create a Cloudflare D1 database, add its ID as the GitHub repository secret CLOUDFLARE_USERS_DB_ID, and redeploy. See the README for setup.")}</p></section>
  {:else}
    <section class="panel panel-pad"><div class="spread"><h2>{t("Custom users")}</h2><button class="btn-quiet" type="button" onclick={load}><Icon name="refresh" />{t("Refresh")}</button></div>
    {#if error}<p class="feedback" data-tone="danger">{t(error)}</p>{:else if !loaded}<p role="status">{t("Loading users…")}</p>{:else if !users.length}<p class="muted">{t("No custom users yet.")}</p>{/if}
    {#each users as user (user.id)}<div class="spread user-row"><div><strong>{user.username}</strong> <span class="pill">{user.enabled ? t("Enabled") : t("Disabled")}</span><p class="small muted">{user.permissions.map(p=>t(labels[p])).join(' · ') || t("Browse only")}</p>{#if user.storage}<p class="small muted">{bytes(user.storage.used)} {t("retained ·")} {bytes(user.storage.reserved)} {t("reserved /")} {user.policy?.storageBytes?bytes(user.policy.storageBytes):t("Unlimited")}</p>{/if}</div><div class="cluster"><button class="btn-quiet" type="button" disabled={busy} onclick={()=>reconcile(user)}>{t("Reconcile storage")}</button><button class="btn-quiet" type="button" onclick={() => inspect(user)}>{t("Sessions")}</button><button class="btn-quiet" type="button" onclick={() => open(user)}><Icon name="pencil" />{t("Edit")}</button><button class="btn-danger" type="button" onclick={() => {deleting=user;formError='';}}><Icon name="trash" />{t("Remove")}</button></div></div>{/each}
    </section>
  {/if}
</div>
{#if editing}<Modal title={chosen ? t("Edit user") : t("Create user")} onclose={close}>
  <form id="managed-user-form" onsubmit={(e)=>{e.preventDefault();void save();}}>
    <label class="field"><span>{t("Username")}</span><input bind:value={username} required minlength="3" maxlength="64" autocomplete="off" /></label>
    <label class="field"><span>{chosen ? t("New password (optional)") : t("Password")}</span><input type="password" bind:value={password} required={!chosen} minlength="12" maxlength="256" autocomplete="new-password" /></label>
    <fieldset class="permission-list"><legend>{t("Permissions")}</legend>{#each USER_PERMISSIONS as permission}<label><input type="checkbox" checked={permissions.includes(permission)} onchange={(e)=> permissions=e.currentTarget.checked ? [...permissions,permission] : permissions.filter(p=>p!==permission)} />{t(labels[permission])}</label>{/each}<label><input type="checkbox" bind:checked={enabled} />{t("Account enabled")}</label></fieldset>
    <label class="field"><span>{t("Account expiry (UTC, optional)")}</span><input type="date" bind:value={expires}/></label>
    <label class="field"><span>{t("Allowed Drive root IDs (comma separated)")}</span><input bind:value={driveIds} placeholder={t("All drives")}/></label>
    <label class="field"><span>{t("Allowed folder IDs (comma separated)")}</span><input bind:value={folderIds} placeholder={t("All folders")}/></label>
    <label class="field"><span>{t("Maximum individual upload (MiB; 0 = unlimited)")}</span><input type="number" min="0" bind:value={maxMiB}/></label>
    <label class="field"><span>{t("Daily upload budget (MiB; 0 = unlimited)")}</span><input type="number" min="0" bind:value={dailyMiB}/></label>
    <label class="field"><span>{t("Retained storage (MiB; 0 = unlimited)")}</span><input type="number" min="0" bind:value={storageMiB}/></label><label><input type="checkbox" bind:checked={restrictRead}/> {t("Restrict browsing as well as writes")}</label>
    <p class="small muted">{t("Public visitors can still browse public files when signed out. For private file access, enable the private index.")}</p>
    {#if formError}<p class="feedback" data-tone="danger">{t(formError)}</p>{/if}
  </form>
  {#snippet actions()}<button type="button" class="btn-quiet" onclick={close} disabled={busy}>{t("Cancel")}</button><button type="submit" form="managed-user-form" class="btn-primary" disabled={busy}>{t("Save user")}</button>{/snippet}
</Modal>{/if}
{#if deleting}<Modal title={t("Remove user")} onclose={close}><p>{t("Remove")} {deleting.username} {t("and revoke their sessions?")}</p>{#if formError}<p class="feedback" data-tone="danger">{t(formError)}</p>{/if}{#snippet actions()}<button class="btn-quiet" type="button" onclick={close}>{t("Cancel")}</button><button class="btn-danger" type="button" onclick={remove} disabled={busy}>{t("Remove user")}</button>{/snippet}</Modal>{/if}
{#if sessions && sessionUser}<Modal title={t("Sessions: ")+sessionUser.username} onclose={()=>sessions=null}><p>{sessions.length} {t("active sessions.")}</p>{#each sessions as session}<p>{t("Expires")} {new Date(session.expires).toLocaleString()}</p>{/each}{#snippet actions()}<button class="btn-danger" type="button" onclick={revoke}>{t("Revoke all sessions")}</button>{/snippet}</Modal>{/if}
<style>
  .user-row { padding: 1rem 0; border-top: 1px solid var(--line); flex-wrap: wrap; }
  .user-row p { margin: .4rem 0 0; }
  .permission-list { display: grid; gap: .8rem; border: 0; padding: .75rem 0; margin: 0; }
  .permission-list label { display: flex; align-items: center; gap: .6rem; }
</style>
