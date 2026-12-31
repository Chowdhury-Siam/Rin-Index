<script lang="ts">
  import {t} from '../lib/i18n.svelte';
 import {comicPages,comicImage,type ComicPage} from '../lib/cbz';
 import {rawUrl,message} from '../lib/api';
 let {id,size}:{id:string;size:number}=$props();
 let archive=$state<ArrayBuffer|null>(null),pages=$state<ComicPage[]>([]),page=$state(0),url=$state(''),error=$state(''),busy=$state(true);
 $effect(()=>{const file=id,limit=128*1024*1024,controller=new AbortController();archive=null;pages=[];page=0;busy=true;error='';
 (async()=>{try{if(size>limit)throw new Error('CBZ preview supports archives up to 128 MiB.');const r=await fetch(rawUrl(file),{signal:controller.signal});if(!r.ok||!r.body)throw new Error('Cannot open comic.');const reader=r.body.getReader();const parts:Uint8Array<ArrayBuffer>[]=[];let length=0;try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>limit)throw new Error('CBZ preview supports archives up to 128 MiB.');parts.push(new Uint8Array(part.value));}}finally{await reader.cancel();}const b=await new Blob(parts).arrayBuffer(),found=comicPages(b);if(!found.length)throw new Error('No supported images found.');if(!controller.signal.aborted){archive=b;pages=found;}}catch(e){if(!controller.signal.aborted)error=message(e);}finally{if(!controller.signal.aborted)busy=false;}})();return()=>controller.abort();});
 $effect(()=>{const b=archive,p=pages[page];url='';if(!b||!p)return;let cancelled=false,created='';comicImage(b,p).then(image=>{if(!cancelled){created=URL.createObjectURL(image);url=created;}}).catch(e=>{if(!cancelled)error=message(e);});return()=>{cancelled=true;if(created)URL.revokeObjectURL(created);};});
 function keys(e:KeyboardEvent){if(e.target instanceof HTMLElement&&/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;if(e.key==='ArrowRight'&&page<pages.length-1)page++;else if(e.key==='ArrowLeft'&&page>0)page--;}
</script>
<svelte:window onkeydown={keys}/>
{#if error}<p class="feedback" data-tone="danger">{t(error)}</p>{:else if busy}<p role="status">{t("Opening comic…")}</p>{:else}<div class="cluster"><button disabled={page===0} onclick={()=>page--}>{t("Previous")}</button><span>{page+1} / {pages.length}</span><button disabled={page===pages.length-1} onclick={()=>page++}>{t("Next")}</button></div>{#if url}<img class="image-preview" src={url} alt={pages[page]?.name||t("Comic page")}/>{:else}<p role="status">{t("Loading page…")}</p>{/if}{/if}
