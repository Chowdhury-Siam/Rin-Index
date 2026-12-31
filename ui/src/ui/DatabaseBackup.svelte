<script lang="ts">
  import {t} from '../lib/i18n.svelte';
 import {api,message} from '../lib/api';import {toast,refreshConfig} from '../lib/stores.svelte';
 let password=$state(''),file=$state<File|null>(null),busy=$state(false),error=$state(''),confirmation=$state('');
 async function backup(){busy=true;error='';try{const data=await api.backup(password),blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='rin-index-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);password='';toast('Encrypted database backup exported.');}catch(e){error=message(e);}finally{busy=false;}}
 async function restore(){if(!file||confirmation!=='RESTORE'||!confirm(t('Replace all workspace data with this backup? Existing custom sessions and share links will be revoked.')))return;busy=true;error='';try{if(file.size>7000000)throw new Error('Backup file is too large for browser restore.');await api.restoreBackup(password,JSON.parse(await file.text()));password='';file=null;confirmation='';await refreshConfig();toast('Database restored. Share links were rotated.');}catch(e){error=message(e);}finally{busy=false;}}
</script>
<section class="panel panel-pad"><h2>{t("Database backup and restore")}</h2><p class="small muted">{t("Export encrypted accounts, permissions, settings, shares, activity, trash records, covers and storage records. Keep the passphrase safe. Pause active uploads before restoring. Restoring replaces workspace records, signs out custom users and rotates share URLs. Drive files and deployment secrets are not included.")}</p>
<label class="field"><span>{t("Backup passphrase (at least 12 characters)")}</span><input type="password" bind:value={password} autocomplete="new-password" minlength="12" maxlength="256" disabled={busy}/></label>
<button class="btn-primary" disabled={busy||password.length<12} onclick={backup}>{t("Export encrypted database")}</button>
<label class="field"><span>{t("Encrypted backup file")}</span><input type="file" accept=".json,application/json" disabled={busy} onchange={e=>file=e.currentTarget.files?.[0]||null}/></label>
{#if file}<label class="field"><span>{t("Type RESTORE to replace workspace data")}</span><input bind:value={confirmation} disabled={busy} autocomplete="off"/></label><button class="btn-danger" disabled={busy||password.length<12||confirmation!=='RESTORE'} onclick={restore}>{t("Restore database")}</button>{/if}
{#if error}<p class="feedback" data-tone="danger" role="alert">{t(error)}</p>{/if}
</section>
