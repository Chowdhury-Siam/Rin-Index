<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import Icon from './Icon.svelte';
  import VideoPlayer from './VideoPlayer.svelte';
  import { rawUrl, itemUrl, downloadUrl, canDownload } from '../lib/api';
  import { navigate, appState } from '../lib/stores.svelte';
  import type { DriveFile } from '../../../shared/types';
  import { nextVideo as followingVideo, type FolderOrder } from '../lib/folder-playback';
  /** Video uses the Amaterasu stream player; audio keeps Google Drive Index's folder playlist. */
  let { file, siblings = [], order, autoplay = false, onerror }: { file: DriveFile; siblings?: DriveFile[]; order: FolderOrder; autoplay?: boolean; onerror: (message: string) => void } = $props();
  const video = $derived(file.mimeType.startsWith('video/'));
  let element = $state<HTMLMediaElement | null>(null);
  const stem = (name: string) => name.replace(/\.[^.]+$/, '').toLowerCase();
  function assToVtt(text:string){
    const stamp=(v:string)=>{const [h,m,s]=v.trim().split(':');return h.padStart(2,'0')+':'+m+':'+Number(s).toFixed(3).padStart(6,'0');};
    const cues:string[]=[];let fields:string[]=[];
    for(const line of text.split(/\r?\n/)){
      if(/^Format:/i.test(line)&&line.toLowerCase().includes('start')&&line.toLowerCase().includes('end'))fields=line.slice(7).split(',').map(x=>x.trim().toLowerCase());
      if(!/^Dialogue:/i.test(line)||!fields.length)continue;
      const values=line.slice(9).split(','),start=fields.indexOf('start'),end=fields.indexOf('end'),t=fields.indexOf('text');
      if(start<0||end<0||t<0||values.length<fields.length||!/^\d+:\d+:\d+\.\d+$/.test(values[start].trim())||!/^\d+:\d+:\d+\.\d+$/.test(values[end].trim()))continue;
      const content=values.slice(t).join(',').replace(/\{[^}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      cues.push(stamp(values[start])+' --> '+stamp(values[end])+'\n'+content);
    }return 'WEBVTT\n\n'+cues.join('\n\n');
  }
  // Subtitles beside the video: "Movie.srt", "Movie.en.vtt", "Movie.English.srt".
  const subtitleFiles = $derived(video ? siblings.filter(f => /\.(vtt|srt|ass|ssa)$/i.test(f.name) && stem(f.name).startsWith(stem(file.name))) : []);
  let tracks = $state<{ label: string; lang: string; src: string }[]>([]);
  $effect(() => {
    const files = subtitleFiles, controller = new AbortController(), urls: string[] = [];
    tracks = [];
    Promise.all(files.map(async f => {
      const response = await fetch(rawUrl(f.id), { signal: controller.signal }); if (!response.ok) return null;
      if(Number(f.size||0)>2*1024*1024)return null;
      let text = await response.text();
      if (/\.(ass|ssa)$/i.test(f.name)) text=assToVtt(text);
      // Browsers only read WebVTT, so SubRip files are converted on the fly.
      if (/\.srt$/i.test(f.name)) text = 'WEBVTT\n\n' + text.replace(/\r/g, '').replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, '$1.$2');
      const src = URL.createObjectURL(new Blob([text], { type: 'text/vtt' })); urls.push(src);
      const tag = stem(f.name).slice(stem(file.name).length).replace(/^[.\s_-]+/, '');
      return { label: tag || 'Subtitles', lang: /^[a-z]{2,3}$/i.test(tag) ? tag.toLowerCase() : '', src };
    })).then(list => { if (!controller.signal.aborted) tracks = list.filter((t): t is NonNullable<typeof t> => !!t); }).catch(() => {});
    return () => { controller.abort(); urls.forEach(URL.revokeObjectURL); };
  });
  // Audio plays through the folder like Google Drive Index's playlist.
  const playlist = $derived(video ? [] : siblings.filter(f => f.mimeType.startsWith('audio/')));
  const position = $derived(playlist.findIndex(f => f.id === file.id));
  // Videos play on through the folder too, when autoplay next is on.
  let showPlaylist=$state(false);
  const videos=$derived(siblings.filter(f=>f.mimeType.startsWith('video/')));
  const nextVideo = $derived(video ? followingVideo(siblings, file.id) : null);
  function play(next: DriveFile | undefined | null) { if (!next) return; const url = new URL(itemUrl(next), location.origin); url.searchParams.set('autoplay', '1'); if (video) { url.searchParams.set('sort', order.sort); url.searchParams.set('dir', order.dir); if (next.path) url.searchParams.set('id', next.id); } navigate(url.pathname + url.search); }
  /** Audio keys: Space/K play, M mute, ←/→ seek 10 s, ↑/↓ volume. */
  function keys(event: KeyboardEvent) {
    const media = element; if (!media || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'k') media.paused ? void media.play() : media.pause();
    else if (key === 'm') media.muted = !media.muted;
    else if (key === 'arrowright') media.currentTime = Math.min(media.duration || Infinity, media.currentTime + 10);
    else if (key === 'arrowleft') media.currentTime = Math.max(0, media.currentTime - 10);
    else if (key === 'arrowup') media.volume = Math.min(1, media.volume + 0.1);
    else if (key === 'arrowdown') media.volume = Math.max(0, media.volume - 0.1);
    else return;
    event.preventDefault();
  }
</script>
{#if video}
  <VideoPlayer {file} {tracks} {autoplay} download={canDownload(file, appState.config) ? downloadUrl(file) : null} next={nextVideo} onnext={() => play(nextVideo)} />
  {#if videos.length>1}<div class="panel-pad"><button class="btn-quiet" type="button" onclick={()=>showPlaylist=!showPlaylist}>{showPlaylist?t("Hide playlist"):t("Show playlist")}</button>{#if showPlaylist}<ol class="playlist">{#each videos as item (item.id)}<li><button class="btn-quiet" type="button" class:current={item.id===file.id} onclick={()=>play(item)}>{item.name}</button></li>{/each}</ol>{/if}</div>{/if}
{:else}
  <div class="audio-preview">
    <span class="tile tile-lg"><Icon name="music" size={40} /></span>
    <h2>{file.name}</h2>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <audio bind:this={element} controls preload="metadata" {autoplay} src={rawUrl(file.id)} tabindex="0" onkeydown={keys} onended={() => play(playlist[position + 1])} onerror={() => onerror('Your browser can’t play this audio format. Download it to use another player.')}></audio>
    {#if playlist.length > 1}
      <div class="cluster playlist-controls"><button class="btn-quiet" type="button" disabled={position <= 0} onclick={() => play(playlist[position - 1])}><Icon name="skip-back" size={16} />{t("Previous")}</button><span class="small muted numeric">{position + 1} {t("of")} {playlist.length}</span><button class="btn-quiet" type="button" disabled={position >= playlist.length - 1} onclick={() => play(playlist[position + 1])}>{t("Next")}<Icon name="skip-forward" size={16} /></button></div>
      <ol class="playlist" aria-label={t("Playlist")}>{#each playlist as track (track.id)}<li><a href={itemUrl(track)} class:current={track.id === file.id} aria-current={track.id === file.id ? 'true' : undefined}><Icon name={track.id === file.id ? 'play' : 'music'} size={14} /><span class="truncate">{track.name}</span></a></li>{/each}</ol>
    {/if}
  </div>
{/if}
