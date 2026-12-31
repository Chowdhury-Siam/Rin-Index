<script lang="ts">
  import {t,locale,setLanguage} from '../lib/i18n.svelte';
 import {onMount,onDestroy,untrack} from 'svelte';
 import {request,message,ApiError} from '../lib/api';
 import {bytes} from '../lib/format';
 import {UploadEngine,uploadTransport,type UploadJob} from '../lib/upload-engine';
 import {FOLDER_MIME,type DriveFile,type UploadSession} from '../../../shared/types';
 import BrandMark from '../ui/BrandMark.svelte';import Progress from '../ui/Progress.svelte';
 let {token}:{token:string}=$props();
 const base=$derived('/api/share/'+token);
 type Info={id:string;name:string;mode:'file'|'folder'|'upload';expires:number;limit:number;count:number;maxFileBytes:number};
 type Listing={folder:{id:string;name:string};parent:string|null;files:DriveFile[];nextPageToken?:string};
 let info=$state<Info|null>(null),listing=$state<Listing|null>(null),password=$state(''),error=$state(''),loading=$state(true),busy=$state(false),jobs=$state<UploadJob[]>([]);
 const key=(job:UploadJob)=>'rin-share-upload:'+token+':'+JSON.stringify([job.file.name,job.file.size,job.file.lastModified]);
 const engine=new UploadEngine(()=>jobs,job=>{
   const i=jobs.findIndex(j=>j.id===job.id);if(i>=0)jobs[i]={...job};
   try{if(job.session&&['queued','uploading','paused'].includes(job.status))localStorage.setItem(key(job),JSON.stringify(job.session));else if(job.status==='done'||job.status==='cancelled')localStorage.removeItem(key(job));}catch{/* optional resume storage */}
 },uploadTransport('/api/share/'+untrack(()=>token)+'/uploads'));
 async function list(id='',more=false){busy=true;error='';try{const page=await request<Listing>(base+'/list?'+new URLSearchParams({...(id?{id}:{}),...(more&&listing?.nextPageToken?{pageToken:listing.nextPageToken}:{})}));listing=more&&listing?{...page,files:[...listing.files,...page.files]}:page;}catch(e){error=message(e);}finally{busy=false;}}
 async function opened(value:Info){info=value;if(value.mode==='folder')await list(value.id);}
 onMount(()=>{void (async()=>{try{await opened(await request<Info>(base+'/open'));}catch(e){if(!(e instanceof ApiError&&e.status===401))error=message(e);}finally{loading=false;}})();});
 async function unlock(){busy=true;error='';try{await opened(await request<Info>(base+'/open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})}));password='';}catch(e){error=message(e);}finally{busy=false;}}
 function add(files:FileList|null){if(!files||info?.mode!=='upload')return;error='';const accepted=[...files].filter(f=>{if(f.size>info!.maxFileBytes){error='Some files exceed the upload limit.';return false;}return true;});
 const added=engine.enqueue(accepted.map(file=>({file,path:'/'})));
 for(const job of added)try{const saved=JSON.parse(localStorage.getItem(key(job))||'null') as UploadSession|null;if(saved?.total===job.file.size&&!jobs.some(j=>j.session?.token===saved.token))job.session=saved;}catch{/* optional */}
 jobs.push(...added);engine.pump();}
 function leaving(e:BeforeUnloadEvent){if(jobs.some(j=>j.status==='uploading'||j.status==='queued')){e.preventDefault();e.returnValue='';}}
 onDestroy(()=>{for(const job of jobs)if(job.status==='queued'||job.status==='uploading')engine.pause(job);});
</script>
<svelte:window onbeforeunload={leaving}/>
<main class="gate-page"><section class="panel panel-pad public-share">
 <div class="cluster"><BrandMark size={32}/><strong>Rin Index</strong><select aria-label={t("Language")} value={locale.language} onchange={e=>setLanguage(e.currentTarget.value as "en"|"bn")}><option value="en">{t("EN")}</option><option value="bn">বাংলা</option></select></div>
 {#if loading}<p role="status">{t("Opening share…")}</p>{:else if !info}<h1>{t("Open shared link")}</h1><form onsubmit={e=>{e.preventDefault();void unlock();}}><label class="field"><span>{t("Password (if required)")}</span><input type="password" bind:value={password} maxlength="256" autocomplete="off"/></label><button class="btn-primary" disabled={busy}>{t("Open share")}</button></form>
 {:else}<h1>{info.name}</h1>
 {#if info.mode==='file'}<a class="btn btn-primary" download href={base+'/download/'+encodeURIComponent(info.id)}>{t("Download file")}</a>
 {:else if info.mode==='folder'}<p class="muted">{t("Shared folder")}</p>{#if listing}<div class="spread"><h2>{listing.folder.name}</h2>{#if listing.parent}<button class="btn-quiet" disabled={busy} onclick={()=>list(listing!.parent!)}>{t("Up one folder")}</button>{/if}</div>{#each listing.files as file (file.id)}<div class="spread share-row"><div><strong>{file.name}</strong><p class="small muted">{file.mimeType===FOLDER_MIME?t("Folder"):bytes(file.size)}</p></div>{#if file.mimeType===FOLDER_MIME}<button class="btn-quiet" disabled={busy} onclick={()=>list(file.id)}>{t("Open")}</button>{:else if file.capabilities?.canDownload!==false}<a class="btn btn-quiet" download href={base+'/download/'+encodeURIComponent(file.id)}>{t("Download")}</a>{/if}</div>{:else}<p>{t("This folder is empty.")}</p>{/each}{#if listing.nextPageToken}<button class="btn-quiet" disabled={busy} onclick={()=>list(listing!.folder.id,true)}>{t("Load more")}</button>{/if}{/if}
 {:else}<p>{t("Upload-only link · maximum")} {bytes(info.maxFileBytes)} {t("per file. Existing files are not visible. Re-adding the same file resumes its saved session.")}</p><label class="field"><span>{t("Choose files")}</span><input type="file" multiple onchange={e=>{add(e.currentTarget.files);e.currentTarget.value='';}}/></label>
 {#each jobs as job (job.id)}<div class="share-row"><div class="spread"><strong>{job.file.name}</strong><span>{bytes(job.committed)} / {bytes(job.file.size)}</span></div><Progress value={job.file.size?job.sent/job.file.size*100:job.status==='done'?100:0} label={job.file.name}/><div class="spread"><span class="small muted">{t(job.status)} · {bytes(job.speed)}/s</span><div class="cluster">{#if job.status==='uploading'||job.status==='queued'}<button class="btn-quiet" onclick={()=>engine.pause(job)}>{t("Pause")}</button>{:else if job.status==='paused'||job.status==='error'}<button class="btn-quiet" onclick={()=>engine.resume(job)}>{t("Retry / resume")}</button>{/if}{#if !['done','cancelled'].includes(job.status)}<button class="btn-danger" onclick={()=>engine.cancel(job)}>{t("Cancel")}</button>{/if}</div></div>{#if job.error}<p class="small feedback" data-tone="danger">{job.error}</p>{/if}</div>{/each}{/if}
 <p class="small muted">{t("Expires")} {new Date(info.expires).toLocaleString()}</p>{/if}
 {#if error}<p class="feedback" data-tone="danger" role="alert">{t(error)}</p>{/if}
</section></main>
<style>.public-share{width:min(100%,48rem);max-height:90vh;overflow:auto}.share-row{padding:.7rem 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.share-row p{margin:.2rem 0}</style>
