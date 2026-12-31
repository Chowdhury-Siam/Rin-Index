<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import { onDestroy, tick, untrack } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import { rawUrl } from '../lib/api';
  import { watch,shelf } from '../lib/shelf.svelte';
  import { bytes } from '../lib/format';
  import type { DriveFile } from '../../../shared/types';

  /**
   * The Amaterasu stream player (from Amaterasu's file-to-link pages), in the index's design:
   * custom controls, ±10 s seek, buffered progress with hover time, audio and subtitle tracks,
   * speed, loop, picture-in-picture, theater mode, touch gestures, toasts and a shortcuts sheet.
   */
  let { file, tracks = [], autoplay = false, download = null, next = null, onnext }: {
    file: DriveFile;
    tracks?: { label: string; lang: string; src: string }[];
    autoplay?: boolean;
    download?: string | null;
    next?: DriveFile | null;
    onnext?: () => void;
  } = $props();

  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const store = {
    get(key: string) { try { return localStorage.getItem('amaterasu_' + key); } catch { return null; } },
    set(key: string, value: string) { try { localStorage.setItem('amaterasu_' + key, value); } catch { /* Preferences are optional. */ } }
  };
  // Where each video stopped, so it resumes there. Kept to the 100 most recent videos.
  const positions = {
    read(): Record<string, number> { try { return JSON.parse(store.get('positions') || '{}'); } catch { return {}; } },
    save(id: string, seconds: number | null) {
      const all = this.read(); delete all[id];
      if (seconds !== null) all[id] = Math.floor(seconds);
      store.set('positions', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-100))));
    }
  };
  let savedAt = 0;
  let countdown=$state(0),captionSize=$state(Number(store.get('captionSize')||100)),captionColor=$state(store.get('captionColor')||'#ffffff');
  let holdTimer=0,holdRate=0,holding=false,spacePressed=false;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const time = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds), h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };

  let shell = $state<HTMLDivElement | null>(null);
  let video = $state<HTMLVideoElement | null>(null);
  let bar = $state<HTMLDivElement | null>(null);
  let help = $state<HTMLDialogElement | null>(null);

  let paused = $state(true), idle = $state(false), ready = $state(false);
  let current = $state(0), duration = $state(0), buffered = $state(0);
  let volume = $state(1), muted = $state(false), rate = $state(1), loop = $state(false);
  // Autoplay the next video by default, while respecting a saved opt-out.
  let autoNext = $state(store.get('autonext') !== 'false'), ended = $state(false);
  let panel = $state<'settings' | 'audio' | 'subtitles' | null>(null);
  let failed = $state(''), stats = $state(''), showStats = $state(false);
  let resolution = $state('Unknown'), fullscreen = $state(false);
  let theater = $state((() => { try { return sessionStorage.getItem('amaterasu_theater') === 'true'; } catch { return false; } })());
  let hover = $state<{ pct: number; text: string } | null>(null), dragging = $state(false);
  let flash = $state<{ text: string; key: number } | null>(null);
  let gesture = $state<{ side: 'left' | 'right'; value: number } | null>(null);
  let ripples = $state<{ x: number; y: number; key: number }[]>([]);
  let toasts = $state<{ text: string; icon: IconName; key: number; leaving: boolean }[]>([]);
  let audioTracks = $state<{ label: string; enabled: boolean }[]>([]);
  let textTracks = $state<{ label: string; showing: boolean }[]>([]);
  let brightness = $state(1);

  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let idleTimer = 0, gestureTimer = 0, frame = 0, serial = 0, lastTap = 0;
  let swipe: { x: number; y: number; side: 'left' | 'right'; moving: boolean; moved: boolean; volume: number; brightness: number } | null = null;
  const pct = $derived(duration > 0 ? clamp(current / duration * 100, 0, 100) : 0);
  const volumeIcon = $derived<IconName>(muted || volume === 0 ? 'muted' : volume < 0.5 ? 'volume-low' : 'volume');

  function toast(text: string, icon: IconName = 'alert', ms = 2200) {
    const key = ++serial;
    toasts = [...toasts.slice(-2), { text, icon, key, leaving: false }];
    setTimeout(() => { toasts = toasts.map(t => t.key === key ? { ...t, leaving: true } : t); }, ms);
    setTimeout(() => { toasts = toasts.filter(t => t.key !== key); }, ms + 200);
  }

  function wake() {
    idle = false;
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => { if (video && !video.paused && !dragging && !panel) idle = true; }, touch ? 4000 : 3000);
  }

  function togglePlay() { if (!video) return; if (video.paused) video.play().catch(() => {}); else video.pause(); }

  function seekBy(delta: number) {
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = clamp(video.currentTime + delta, 0, video.duration);
    flash = { text: (delta < 0 ? '−' : '+') + Math.abs(delta) + 's', key: ++serial };
    wake();
  }

  function setVolume(value: number) {
    if (!video) return;
    video.volume = clamp(value, 0, 1);
    video.muted = video.volume === 0;
  }

  function toggleMute() {
    if (!video) return;
    video.muted = !video.muted;
    toast(video.muted ? 'Muted' : 'Unmuted', video.muted ? 'muted' : 'volume', 1200);
  }

  function setRate(speed: number) {
    if (!video) return;
    video.playbackRate = speed;
    store.set('rate', String(speed));
    toast(`Speed ${speed}×`, 'gauge', 1200);
  }

  function toggleLoop() {
    if (!video) return;
    video.loop = !video.loop; loop = video.loop;
    store.set('loop', String(loop));
    toast(loop ? 'Loop on' : 'Loop off', 'repeat', 1200);
  }

  function toggleAutoNext() {
    autoNext = !autoNext;
    store.set('autonext', String(autoNext));
    toast(autoNext ? 'Autoplay next on' : 'Autoplay next off', 'skip-forward', 1200);
  }

  function togglePanel(name: typeof panel) { panel = panel === name ? null : name; wake(); }

  function toggleTheater() {
    theater = !theater;
    try { sessionStorage.setItem('amaterasu_theater', String(theater)); } catch { /* Optional. */ }
    toast(theater ? 'Theater mode on' : 'Theater mode off', 'theater', 1200);
  }
  $effect(() => { document.body.classList.toggle('player-theater', theater); });
  onDestroy(() => { document.body.classList.remove('player-theater'); cancelAnimationFrame(frame); clearTimeout(idleTimer); clearTimeout(gestureTimer); });

  type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitSupportsPresentationMode?: (mode: string) => boolean; webkitSetPresentationMode?: (mode: string) => void; webkitPresentationMode?: string };
  async function toggleFullscreen() {
    const media = video as WebkitVideo | null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (shell?.requestFullscreen) await shell.requestFullscreen();
      else if (media?.webkitEnterFullscreen) media.webkitEnterFullscreen();
      else toast('Fullscreen isn’t supported on this device');
    } catch {
      if (media?.webkitEnterFullscreen) media.webkitEnterFullscreen(); else toast('Fullscreen isn’t available');
    }
  }

  async function togglePip() {
    const media = video as WebkitVideo | null;
    if (!media) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled && media.requestPictureInPicture) await media.requestPictureInPicture();
      else if (media.webkitSupportsPresentationMode?.('picture-in-picture') && media.webkitSetPresentationMode) media.webkitSetPresentationMode(media.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      else toast('Picture in picture isn’t available here');
    } catch { toast('Picture in picture failed'); }
  }

  function scrubTo(clientX: number) {
    if (!video || !bar || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    video.currentTime = clamp((clientX - rect.left) / rect.width, 0, 1) * video.duration;
    current = video.currentTime;
    wake();
  }
  function hoverAt(clientX: number) {
    if (!bar) return;
    const rect = bar.getBoundingClientRect(), at = clamp((clientX - rect.left) / rect.width, 0, 1);
    hover = { pct: at * 100, text: time(at * duration) };
    if (dragging) scrubTo(clientX);
  }

  function readTracks() {
    const media = video as (HTMLVideoElement & { audioTracks?: ArrayLike<{ label: string; language: string; enabled: boolean }> }) | null;
    if (!media) return;
    const audio = media.audioTracks;
    audioTracks = audio && audio.length > 1 ? Array.from(audio, (t, i) => ({ label: t.label || t.language || `Track ${i + 1}`, enabled: t.enabled })) : [];
    textTracks = Array.from(media.textTracks, (t, i) => ({ label: t.label || t.language || `Subtitles ${i + 1}`, showing: t.mode === 'showing' }));
  }
  function chooseAudio(index: number) {
    const audio = (video as HTMLVideoElement & { audioTracks?: ArrayLike<{ enabled: boolean }> } | null)?.audioTracks;
    if (!audio) return;
    Array.from(audio).forEach((t, i) => { t.enabled = i === index; });
    readTracks();
    toast(`Audio: ${audioTracks[index]?.label}`, 'languages', 1400);
  }
  function chooseSubtitle(index: number) {
    if (!video) return;
    Array.from(video.textTracks).forEach((t, i) => { t.mode = i === index ? 'showing' : 'disabled'; });
    readTracks();store.set('subtitle',index<0?'off':textTracks[index]?.label||'');
    toast(index < 0 ? 'Subtitles off' : `Subtitles: ${textTracks[index]?.label}`, 'captions', 1400);
  }

  function loop$() {
    if (!video) return;
    current = video.currentTime;
    duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (Math.abs(current - savedAt) >= 5) { savedAt = current; positions.save(file.id, current);watch(file,current,duration); }
    if (showStats) {
      const quality = video.getVideoPlaybackQuality?.();
      let ahead = 0;
      for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= current && video.buffered.end(i) >= current) ahead = video.buffered.end(i) - current;
      const states = ['HAVE_NOTHING', 'HAVE_METADATA', 'HAVE_CURRENT_DATA', 'HAVE_FUTURE_DATA', 'HAVE_ENOUGH_DATA'];
      stats = `Buffered ahead: ${ahead.toFixed(1)}s\nDropped frames: ${quality ? `${quality.droppedVideoFrames}/${quality.totalVideoFrames}` : 'n/a'}\nReady state: ${states[video.readyState] ?? 'UNKNOWN'}\nResolution: ${resolution}`;
    }
    frame = requestAnimationFrame(loop$);
  }

  function onBuffered() {
    if (!video || !duration || !video.buffered.length) return;
    let end = 0;
    for (let i = 0; i < video.buffered.length; i++) end = Math.max(end, video.buffered.end(i));
    buffered = clamp(end / duration * 100, 0, 100);
  }

  function onMetadata() {
    if (!video) return;
    resolution = video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : 'Unknown';
    readTracks();
    wake();
    // Short videos and the very start or end are not worth resuming.
    const record=shelf().watch.find(r=>r.file.id===file.id);
    const saved=record&&!record.complete?record.seconds:0;
    if (saved > 0 && saved < video.duration - 1) { video.currentTime = savedAt = saved; toast(`Resumed at ${time(saved)}`, 'play'); }
    if (autoplay) void video.play().catch(() => {});
  }

  function onError() {
    const code = video?.error?.code;
    failed = code === 4 || /\.(mkv|avi|wmv|flv)$/i.test(file.name)
      ? 'Your browser can’t play this format (often MKV or HEVC). Download it, or use “Open in another app” to play it in VLC or MX Player.'
      : `The browser couldn’t load this stream${code ? ` (error ${code})` : ''}.`;
    toast('Playback error');
  }

  function retry() { failed = ''; video?.load(); video?.play().catch(() => {}); }

  function onEnded(){positions.save(file.id,null);watch(file,duration,duration,true);ended=true;}
  function advance() { ended = false; onnext?.(); }
  // The ordered sibling lookup may finish after a short video ends. Wait for it, and cancel on navigation or opt-out.
  $effect(() => {
    if (!ended || !autoNext || !next || !onnext) return;
    const name = next.name; untrack(() => toast(`Up next: ${name}`, 'skip-forward'));
    countdown=5;const timer=window.setInterval(()=>{countdown--;if(countdown<=0){clearInterval(timer);advance();}},1000);return()=>{clearInterval(timer);countdown=0;};
  });

  // Preferences carry over between videos, like the stream player.
  $effect(() => {
    const media = video;
    if (!media) return;
    const v = Number(store.get('volume')), r = Number(store.get('rate'));
    if (store.get('volume') !== null) media.volume = clamp(v, 0, 1);
    if (store.get('muted') !== null) media.muted = store.get('muted') === 'true';
    if (store.get('rate') !== null) media.playbackRate = clamp(r, 0.25, 2);
    media.loop = store.get('loop') === 'true';
    volume = media.volume; muted = media.muted; rate = media.playbackRate; loop = media.loop;
    ready = true;
    frame = requestAnimationFrame(loop$);
    const list = media.textTracks;
    list.addEventListener('change', readTracks); list.addEventListener('addtrack', readTracks); list.addEventListener('removetrack', readTracks);
    return () => { cancelAnimationFrame(frame); list.removeEventListener('change', readTracks); list.removeEventListener('addtrack', readTracks); list.removeEventListener('removetrack', readTracks); };
  });

  // A new file resets the player state.
  $effect(() => { void file.id; ended = false; failed = ''; buffered = 0; current = 0; savedAt = 0; panel = null; resolution = 'Unknown'; });
  // Sidecar subtitles arrive after the video, so the track list refreshes with them.
  $effect(()=>{void tracks.length;tick().then(()=>{readTracks();const pref=store.get('subtitle');if(pref==='off')chooseSubtitle(-1);else if(pref){const i=textTracks.findIndex(t=>t.label===pref);if(i>=0)chooseSubtitle(i);}});});

  function onKey(event: KeyboardEvent) {
    if (!video || help?.open) return;
    const target = event.target as HTMLElement | null;
    if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd') { event.preventDefault(); showStats = !showStats; return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    // Space on a focused button outside the player keeps its normal meaning.
    if (key === ' ' && target && target !== document.body && !shell?.contains(target) && target.closest('button, a, summary')) return;
    if(key===' '){if(event.repeat||spacePressed){event.preventDefault();return;}spacePressed=true;holdTimer=window.setTimeout(()=>{holdTimer=0;if(video&&!video.paused){holdRate=video.playbackRate;video.playbackRate=2;holding=true;toast('2× speed','gauge');}},350);}
    else if(key==='k')togglePlay();
    else if (key === 'arrowleft' || key === 'j') seekBy(-10);
    else if (key === 'arrowright' || key === 'l') seekBy(10);
    else if (key === 'arrowup') { setVolume(video.volume + 0.05); video.muted = false; }
    else if (key === 'arrowdown') setVolume(video.volume - 0.05);
    else if (key === 'm') toggleMute();
    else if (key === 'f') void toggleFullscreen();
    else if (key === 't') toggleTheater();
    else if (key === 'c' && textTracks.length) chooseSubtitle(textTracks.findIndex(t => t.showing) >= 0 ? -1 : 0);
    else if (key === '?') help?.showModal();
    else if (key === 'escape' && panel) panel = null;
    else return;
    event.preventDefault();
  }

  function ripple(x: number, y: number) {
    if (!shell) return;
    const rect = shell.getBoundingClientRect(), key = ++serial;
    ripples = [...ripples, { x: x - rect.left, y: y - rect.top, key }];
    setTimeout(() => { ripples = ripples.filter(r => r.key !== key); }, 700);
  }
  function showGesture(side: 'left' | 'right', value: number) {
    gesture = { side, value: clamp(value, 0, 1) };
    clearTimeout(gestureTimer);
    gestureTimer = window.setTimeout(() => { gesture = null; }, 1500);
  }
  function touchStart(event: TouchEvent) {
    const point = event.touches[0], rect = shell!.getBoundingClientRect();
    swipe = { x: point.clientX, y: point.clientY, side: point.clientX < rect.left + rect.width / 2 ? 'left' : 'right', moving: false, moved: false, volume: video?.volume ?? 1, brightness };
  }
  function touchMove(event: TouchEvent) {
    if (!swipe || event.touches.length !== 1 || !video) return;
    const point = event.touches[0], dx = point.clientX - swipe.x, dy = point.clientY - swipe.y;
    if (!swipe.moving && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) swipe.moving = true;
    if (!swipe.moving) return;
    event.preventDefault();
    swipe.moved = true;
    const delta = (swipe.y - point.clientY) * 0.0025;
    // Left half: brightness. Right half: volume.
    if (swipe.side === 'left') { brightness = clamp(swipe.brightness + delta, 0.2, 2); showGesture('left', (brightness - 0.2) / 1.8); }
    else { setVolume(swipe.volume + delta); showGesture('right', video.volume); }
  }
  function touchEnd(event: TouchEvent) {
    const point = event.changedTouches[0];
    const moved = !swipe || swipe.moved;
    swipe = null;
    if (moved || !(event.target as HTMLElement).classList.contains('am-overlay')) return;
    const now = Date.now();
    if (now - lastTap <= 300) {
      const rect = shell!.getBoundingClientRect(), x = point.clientX - rect.left;
      ripple(point.clientX, point.clientY);
      if (x < rect.width * 0.3) seekBy(-10); else if (x > rect.width * 0.7) seekBy(10); else togglePlay();
      lastTap = 0;
    } else {
      lastTap = now;
      if (idle) wake(); else if (!paused) idle = true;
    }
  }

  const shortcuts: [string, string][] = [['Play or pause', 'Space / K'], ['Back 10 seconds', '← / J'], ['Forward 10 seconds', '→ / L'], ['Volume up', '↑'], ['Volume down', '↓'], ['Mute', 'M'], ['Fullscreen', 'F'], ['Theater mode', 'T'], ['Subtitles on or off', 'C'], ['Shortcuts', '?'], ['Debug stats', 'Ctrl Shift D'], ['Touch: seek', 'Double-tap sides'], ['Touch: volume', 'Swipe right half'], ['Touch: brightness', 'Swipe left half']];
</script>

<svelte:window onkeydown={onKey} onkeyup={(e)=>{if(e.key!==' '||!spacePressed)return;spacePressed=false;clearTimeout(holdTimer);holdTimer=0;if(holding&&video){video.playbackRate=holdRate;holding=false;}else togglePlay();}} onblur={()=>{clearTimeout(holdTimer);holdTimer=0;spacePressed=false;if(holding&&video)video.playbackRate=holdRate;holding=false;}}/>
<svelte:document onfullscreenchange={() => fullscreen = !!document.fullscreenElement} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="am-player" class:is-paused={paused} class:is-idle={idle} class:is-ready={ready} class:is-theater={theater} bind:this={shell}
  onmousemove={wake} onmouseleave={() => { if (!paused && !dragging) { clearTimeout(idleTimer); idleTimer = window.setTimeout(() => idle = true, 600); } }}
  ontouchstart={touchStart} ontouchmove={touchMove} ontouchend={touchEnd}>
  <!-- Captions come from subtitle files beside the video, when there are any. -->
  <!-- svelte-ignore a11y_media_has_caption -->
  <video style:--caption-size={captionSize+'%'} style:--caption-color={captionColor} bind:this={video} playsinline preload="metadata" {autoplay} src={rawUrl(file.id)} poster={'/api/thumb/' + encodeURIComponent(file.id)}
    style:filter={brightness === 1 ? undefined : `brightness(${brightness})`}
    onplay={() => { ended = false; paused = false; wake(); }} onpause={() => { paused = true; idle = false; if(video&&!ended&&!video.ended)watch(file,video.currentTime,video.duration); }}
    onvolumechange={() => { if (!video) return; volume = video.volume; muted = video.muted; store.set('volume', String(volume)); store.set('muted', String(muted)); }}
    onratechange={() => rate = video?.playbackRate ?? 1}
    onprogress={onBuffered} onloadedmetadata={onMetadata} onerror={onError} onended={onEnded}>
    {#each tracks as track, i (track.src)}<track kind="subtitles" src={track.src} label={track.label} srclang={track.lang || undefined} default={i === 0} />{/each}
  </video>

  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="am-overlay" aria-hidden="true" onclick={() => { if (!touch) { panel ? panel = null : togglePlay(); wake(); } }} ondblclick={() => { if (!touch) void toggleFullscreen(); }}></div>
  {#if paused && ready && !failed}<button class="am-big-play" type="button" aria-label={t("Play")} onclick={togglePlay}><Icon name="play" size={30} /></button>{/if}

  {#if ended&&countdown>0&&next}<div class="am-next-card"><strong>{t("Up next in")} {countdown}s</strong><span>{next.name}</span><div class="cluster"><button class="btn-primary" type="button" onclick={advance}>{t("Play now")}</button><button class="btn-quiet" type="button" onclick={()=>ended=false}>{t("Cancel")}</button></div></div>{/if}
  <div class="am-topbar">
    <span class="am-title truncate">{file.name}</span>
    <button class="am-btn" type="button" aria-label={t("Keyboard shortcuts")} title={t("Keyboard shortcuts (?)")} onclick={() => help?.showModal()}><Icon name="help" /></button>
  </div>

  <div class="am-toasts" aria-live="polite">
    {#each toasts as item (item.key)}<div class="am-toast" class:is-leaving={item.leaving}><Icon name={item.icon} size={16} /><span>{item.text}</span></div>{/each}
  </div>
  {#if flash}{#key flash.key}<div class="am-seek-flash">{flash.text}</div>{/key}{/if}
  {#each ripples as r (r.key)}<span class="am-ripple" style:left="{r.x}px" style:top="{r.y}px"></span>{/each}
  {#if gesture}<div class="am-gesture" data-side={gesture.side} aria-hidden="true"><Icon name={gesture.side === 'left' ? 'sun' : volumeIcon} size={16} /><div class="am-gesture-track"><div class="am-gesture-fill" style:height="{gesture.value * 100}%"></div></div></div>{/if}
  {#if showStats}<pre class="am-stats">{stats}</pre>{/if}

  {#if failed}
    <div class="am-error" role="alert">
      <Icon name="alert" size={22} />
      <h2>{t("Playback failed")}</h2>
      <p>{t(failed)}</p>
      <div class="am-error-actions"><button type="button" onclick={retry}><Icon name="refresh" size={16} />{t("Retry")}</button>{#if download}<a href={download} download><Icon name="download" size={16} />{t("Download instead")}</a>{/if}</div>
    </div>
  {/if}

  {#if panel === 'settings'}
<label class="small">{t("Caption size")} <input type="range" min="70" max="180" bind:value={captionSize} onchange={()=>store.set('captionSize',String(captionSize))}/></label><label class="small">{t("Caption color")} <input type="color" bind:value={captionColor} onchange={()=>store.set('captionColor',captionColor)}/></label>
    <div class="am-panel" role="dialog" aria-label={t("Player settings")}>
      <h3>{t("Playback speed")}</h3>
      <div class="am-speeds">{#each SPEEDS as speed (speed)}<button type="button" class="am-chip" class:is-active={rate === speed} aria-pressed={rate === speed} onclick={() => setRate(speed)}>{speed}×</button>{/each}</div>
      <div class="am-row"><span>{t("Resolution")}</span><strong class="numeric">{resolution}</strong></div>
      <div class="am-row"><span>{t("Type")}</span><strong>{file.mimeType}</strong></div>
      <div class="am-row"><span>{t("File size")}</span><strong class="numeric">{bytes(file.size)}</strong></div>
      <div class="am-row"><span>{t("Picture in picture")}</span><button class="am-toggle" type="button" onclick={togglePip}>{t("Open")}</button></div>
      <div class="am-row"><span>{t("Loop")}</span><button class="am-toggle" type="button" aria-pressed={loop} onclick={toggleLoop}>{loop ? t("On") : t("Off")}</button></div>
      {#if next}<div class="am-row"><span>{t("Autoplay next")}</span><button class="am-toggle" type="button" aria-pressed={autoNext} onclick={toggleAutoNext}>{autoNext ? t("On") : t("Off")}</button></div>{/if}
    </div>
  {:else if panel === 'audio'}
    <div class="am-panel" role="dialog" aria-label={t("Audio tracks")}>
      <h3>{t("Audio tracks")}</h3>
      <div class="am-tracks">{#each audioTracks as track, i (i)}<button type="button" class="am-track" aria-pressed={track.enabled} onclick={() => chooseAudio(i)}><span class="am-radio"></span>{track.label}</button>{/each}</div>
    </div>
  {:else if panel === 'subtitles'}
    <div class="am-panel" role="dialog" aria-label={t("Subtitles")}>
      <h3>{t("Subtitles")}</h3>
      <div class="am-tracks">
        <button type="button" class="am-track" aria-pressed={!textTracks.some(t => t.showing)} onclick={() => chooseSubtitle(-1)}><span class="am-radio"></span>{t("Off")}</button>
        {#each textTracks as track, i (i)}<button type="button" class="am-track" aria-pressed={track.showing} onclick={() => chooseSubtitle(i)}><span class="am-radio"></span>{track.label}</button>{/each}
      </div>
    </div>
  {/if}

  <div class="am-controls">
    <div class="am-surface">
      <button class="am-btn am-seek" type="button" aria-label={t("Back 10 seconds")} onclick={() => seekBy(-10)}><Icon name="rewind" size={16} /><span>10</span></button>
      <button class="am-btn am-play" type="button" aria-label={paused ? t("Play") : t("Pause")} onclick={togglePlay}><Icon name={paused ? 'play' : 'pause'} /></button>
      <button class="am-btn am-seek" type="button" aria-label={t("Forward 10 seconds")} onclick={() => seekBy(10)}><Icon name="forward" size={16} /><span>10</span></button>
      {#if next && onnext}<button class="am-btn am-desktop" type="button" aria-label={t("Next: ") + next.name} title={t("Next: ") + next.name} onclick={advance}><Icon name="skip-forward" /></button>{/if}
      <div class="am-volume am-desktop">
        <button class="am-btn" type="button" aria-label={muted ? t("Unmute") : t("Mute")} onclick={toggleMute}><Icon name={volumeIcon} /></button>
        <input type="range" min="0" max="1" step="0.05" aria-label={t("Volume")} value={muted ? 0 : volume} style:--fill="{(muted ? 0 : volume) * 100}%" oninput={(e) => setVolume(Number(e.currentTarget.value))} />
      </div>
      <span class="am-time numeric">{time(current)} <span class="am-time-sep">/</span> {time(duration)}</span>
      <span class="am-spacer"></span>
      {#if audioTracks.length}<button class="am-btn" type="button" aria-label={t("Audio tracks")} aria-expanded={panel === 'audio'} onclick={() => togglePanel('audio')}><Icon name="languages" /></button>{/if}
      {#if textTracks.length}<button class="am-btn" class:is-on={textTracks.some(t => t.showing)} type="button" aria-label={t("Subtitles")} aria-expanded={panel === 'subtitles'} onclick={() => togglePanel('subtitles')}><Icon name="captions" /></button>{/if}
      <button class="am-btn" type="button" aria-label={t("Settings")} aria-expanded={panel === 'settings'} onclick={() => togglePanel('settings')}><Icon name="settings" /></button>
      <button class="am-btn am-desktop" class:is-on={theater} type="button" aria-label={t("Theater mode")} aria-pressed={theater} onclick={toggleTheater}><Icon name="theater" /></button>
      <button class="am-btn" type="button" aria-label={fullscreen ? t("Exit fullscreen") : t("Fullscreen")} onclick={() => void toggleFullscreen()}><Icon name={fullscreen ? 'minimize' : 'maximize'} /></button>

      <div class="am-progress" bind:this={bar} class:is-dragging={dragging} role="slider" tabindex="0" aria-label={t("Seek")} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(current)} aria-valuetext={`${time(current)} of ${time(duration)}`}
        onpointerdown={(e) => { dragging = true; e.currentTarget.setPointerCapture(e.pointerId); scrubTo(e.clientX); }}
        onpointermove={(e) => hoverAt(e.clientX)} onpointerleave={() => { if (!dragging) hover = null; }}
        onpointerup={(e) => { dragging = false; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}>
        <div class="am-rail"><div class="am-buffer" style:width="{buffered}%"></div><div class="am-fill" style:width="{pct}%"></div></div>
        <div class="am-thumb" style:left="{pct}%"></div>
        {#if hover}<div class="am-tip numeric" style:left="{hover.pct}%">{hover.text}</div>{/if}
      </div>
    </div>
  </div>
</div>

<dialog class="am-help" bind:this={help} aria-labelledby="am-help-title" onclick={(e) => { if (e.target === help) help?.close(); }}>
  <div class="am-help-head"><h2 id="am-help-title">{t("Keyboard shortcuts")}</h2><button class="btn-icon" type="button" aria-label={t("Close")} onclick={() => help?.close()}><Icon name="x" /></button></div>
  <div class="am-shortcuts">{#each shortcuts as [label, keys] (label)}<div class="am-shortcut"><span>{t(label)}</span><kbd>{keys}</kbd></div>{/each}</div>
</dialog>

<style>
  video::cue{font-size:var(--caption-size,100%);color:var(--caption-color,#fff)}
  .am-next-card{position:absolute;z-index:12;right:1rem;bottom:5rem;display:grid;gap:.6rem;background:#151515ef;color:white;padding:1rem;border-radius:12px;max-width:min(90%,24rem)}
  .am-player {
    color-scheme: dark;
    --p-text: oklch(0.97 0 0);
    --p-muted: oklch(0.97 0 0 / 0.7);
    --p-accent: var(--accent);
    --p-on-accent: var(--button-text);
    --p-glass: oklch(0.13 0 0 / 0.78);
    --p-panel: oklch(0.16 0 0 / 0.96);
    --p-edge: oklch(1 0 0 / 0.12);
    --p-control: oklch(1 0 0 / 0.08);
    --p-control-hover: oklch(1 0 0 / 0.16);
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    min-height: 13rem;
    max-height: 78svh;
    overflow: hidden;
    border-radius: inherit;
    background: #000;
    color: var(--p-text);
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    isolation: isolate;
  }
  .am-player:fullscreen { max-width: none; max-height: none; min-height: 0; aspect-ratio: auto; width: 100%; height: 100%; border-radius: 0; }
  .am-player.is-theater:not(:fullscreen) { max-height: 86svh; }
  .am-player video { position: absolute; inset: 0; width: 100%; height: 100%; max-height: none; object-fit: contain; object-position: center; background: #000; display: block; }
  .am-player.is-idle:not(.is-paused) { cursor: none; }

  .am-overlay { position: absolute; inset: 0; z-index: 2; cursor: pointer; }
  .am-big-play {
    position: absolute; left: 50%; top: 50%; z-index: 3; width: 4.5rem; height: 4.5rem; min-width: 0; padding: 0 0 0 4px;
    display: grid; place-items: center; border: 1px solid var(--p-edge); border-radius: 50%;
    background: var(--p-glass); color: var(--p-text); cursor: pointer;
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 18px 45px oklch(0 0 0 / 0.45);
    transform: translate(-50%, -50%); transition: transform 160ms var(--ease-out), background 160ms var(--ease-out);
  }
  .am-big-play:hover { transform: translate(-50%, -50%) scale(1.06); background: var(--p-accent); color: var(--p-on-accent); }

  .am-topbar, .am-controls { position: absolute; left: 0; right: 0; z-index: 4; transition: opacity 0.35s ease; }
  .am-topbar { top: 0; display: flex; align-items: center; gap: var(--space-3); padding: 0.625rem 0.625rem 1.5rem 1rem; background: linear-gradient(to bottom, oklch(0 0 0 / 0.62), transparent); }
  .am-title { flex: 1; min-width: 0; font-size: var(--text-small); font-weight: 560; color: var(--p-muted); }
  .am-controls { bottom: 0; padding: 1.5rem 0.875rem 0.875rem; background: linear-gradient(to top, oklch(0 0 0 / 0.72), transparent); }
  .am-player.is-idle:not(.is-paused) .am-controls, .am-player.is-idle:not(.is-paused) .am-topbar { opacity: 0; pointer-events: none; }
  .am-player:not(.is-ready) .am-controls { display: none; }

  .am-surface {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; padding: 0.5rem 0.625rem 0.625rem;
    border: 1px solid var(--p-edge); border-radius: var(--radius-md);
    background: var(--p-glass); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    box-shadow: 0 18px 45px oklch(0 0 0 / 0.35);
  }
  .am-spacer { flex: 1; }
  .am-btn {
    width: 2.25rem; height: 2.25rem; min-width: 0; padding: 0; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 1px;
    border: 0; border-radius: var(--radius-sm); background: var(--p-control); color: var(--p-text); cursor: pointer;
    transition: background 140ms var(--ease-out), transform 140ms var(--ease-out);
  }
  .am-btn:hover, .am-btn:focus-visible { background: var(--p-control-hover); outline: none; }
  .am-btn:focus-visible { box-shadow: 0 0 0 2px var(--p-accent); }
  .am-btn:active { transform: scale(0.95); }
  .am-btn.is-on { background: var(--p-accent); color: var(--p-on-accent); }
  .am-play { background: var(--p-accent); color: var(--p-on-accent); }
  .am-play:hover, .am-play:focus-visible { background: var(--p-accent); filter: brightness(0.92); }
  .am-seek { width: 2.75rem; font-size: 0.6875rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .am-time { font-size: 0.75rem; color: var(--p-muted); padding-inline: 0.375rem; white-space: nowrap; }
  .am-time-sep { opacity: 0.5; }

  .am-volume { display: flex; align-items: center; gap: 0.25rem; }
  .am-volume input { width: 0; opacity: 0; transition: width 180ms var(--ease-out), opacity 180ms var(--ease-out); appearance: none; -webkit-appearance: none; height: 4px; border-radius: 999px; cursor: pointer;
    background: linear-gradient(to right, var(--p-accent) var(--fill), oklch(1 0 0 / 0.2) var(--fill)); }
  .am-volume:hover input, .am-volume input:focus-visible { width: 5rem; opacity: 1; }
  .am-volume input::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; border-radius: 50%; background: var(--p-accent); border: 0; }
  .am-volume input::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: var(--p-accent); border: 0; }

  .am-progress { order: 10; position: relative; width: 100%; height: 1.25rem; display: flex; align-items: center; cursor: pointer; outline: none; touch-action: none; }
  .am-rail { position: relative; width: 100%; height: 5px; border-radius: 999px; background: oklch(1 0 0 / 0.18); overflow: hidden; transition: height 120ms var(--ease-out); }
  .am-progress:hover .am-rail, .am-progress:focus-visible .am-rail, .am-progress.is-dragging .am-rail { height: 7px; }
  .am-buffer, .am-fill { position: absolute; inset: 0 auto 0 0; border-radius: inherit; pointer-events: none; }
  .am-buffer { background: oklch(1 0 0 / 0.3); }
  .am-fill { background: var(--p-accent); }
  .am-thumb { position: absolute; top: 50%; width: 13px; height: 13px; border-radius: 50%; background: var(--p-accent); box-shadow: 0 0 0 4px oklch(1 0 0 / 0.16); transform: translate(-50%, -50%) scale(0.8); opacity: 0.9; pointer-events: none; transition: transform 120ms var(--ease-out); }
  .am-progress:hover .am-thumb, .am-progress:focus-visible .am-thumb, .am-progress.is-dragging .am-thumb { transform: translate(-50%, -50%) scale(1); opacity: 1; }
  .am-progress:focus-visible .am-rail { box-shadow: 0 0 0 2px oklch(1 0 0 / 0.35); }
  .am-tip { position: absolute; bottom: 1.375rem; padding: 0.25rem 0.5rem; border-radius: var(--radius-xs); background: oklch(0 0 0 / 0.85); border: 1px solid var(--p-edge); font-size: 0.6875rem; white-space: nowrap; transform: translateX(-50%); pointer-events: none; }

  .am-panel {
    position: absolute; right: 0.875rem; bottom: 6.25rem; z-index: 6; width: min(20rem, calc(100% - 1.75rem)); max-height: calc(100% - 8rem); overflow-y: auto;
    padding: 0.875rem; border: 1px solid var(--p-edge); border-radius: var(--radius-md); background: var(--p-panel); box-shadow: 0 24px 64px oklch(0 0 0 / 0.45);
    animation: am-rise 160ms var(--ease-out) both;
  }
  .am-panel h3 { margin: 0 0 0.625rem; font-size: 0.8125rem; font-weight: 600; color: var(--p-text); }
  .am-speeds { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.375rem; margin-bottom: 0.625rem; }
  .am-chip, .am-toggle { min-height: 0; height: auto; border: 1px solid var(--p-edge); border-radius: 999px; padding: 0.375rem 0.5rem; background: var(--p-control); color: var(--p-text); font: inherit; font-size: 0.75rem; cursor: pointer; }
  .am-chip:hover, .am-toggle:hover { background: var(--p-control-hover); }
  .am-chip.is-active, .am-toggle[aria-pressed='true'] { background: var(--p-accent); border-color: var(--p-accent); color: var(--p-on-accent); }
  .am-toggle { padding-inline: 0.75rem; }
  .am-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.5rem 0; border-top: 1px solid oklch(1 0 0 / 0.08); font-size: 0.75rem; color: var(--p-muted); }
  .am-row strong { color: var(--p-text); font-weight: 560; overflow-wrap: anywhere; text-align: right; }
  .am-tracks { display: grid; gap: 0.25rem; }
  .am-track { min-height: 0; height: auto; display: flex; align-items: center; gap: 0.625rem; padding: 0.5rem 0.625rem; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--p-text); font: inherit; font-size: 0.8125rem; text-align: left; cursor: pointer; }
  .am-track:hover { background: var(--p-control); }
  .am-radio { width: 0.875rem; height: 0.875rem; flex: none; border-radius: 50%; border: 1.5px solid var(--p-muted); }
  .am-track[aria-pressed='true'] .am-radio { border: 4px solid var(--p-accent); }

  .am-toasts { position: absolute; top: 3.25rem; left: 50%; z-index: 8; display: grid; gap: 0.5rem; justify-items: center; transform: translateX(-50%); pointer-events: none; }
  .am-toast { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.875rem; border: 1px solid var(--p-edge); border-radius: 999px; background: var(--p-panel); font-size: 0.8125rem; white-space: nowrap; box-shadow: 0 18px 42px oklch(0 0 0 / 0.4); animation: am-toast-in 180ms var(--ease-out) both; }
  .am-toast.is-leaving { animation: am-toast-out 180ms ease both; }
  .am-seek-flash { position: absolute; left: 50%; top: 50%; z-index: 5; padding: 0.75rem 1.125rem; border-radius: 999px; background: oklch(0 0 0 / 0.7); font-weight: 750; font-variant-numeric: tabular-nums; pointer-events: none; animation: am-flash 800ms ease both; }
  .am-ripple { position: absolute; z-index: 3; width: 5.5rem; height: 5.5rem; border-radius: 50%; border: 2px solid oklch(1 0 0 / 0.65); background: oklch(1 0 0 / 0.14); transform: translate(-50%, -50%); pointer-events: none; animation: am-ripple 700ms ease-out both; }
  .am-gesture { position: absolute; top: 50%; z-index: 5; width: 2.875rem; padding: 0.625rem 0; display: grid; justify-items: center; border-radius: 999px; background: oklch(0 0 0 / 0.72); transform: translateY(-50%); pointer-events: none; }
  .am-gesture[data-side='left'] { left: 1.125rem; }
  .am-gesture[data-side='right'] { right: 1.125rem; }
  .am-gesture-track { width: 6px; height: 7.5rem; margin-top: 0.375rem; border-radius: 999px; background: oklch(1 0 0 / 0.16); display: flex; align-items: flex-end; overflow: hidden; }
  .am-gesture-fill { width: 100%; border-radius: inherit; background: var(--p-accent); }
  .am-stats { position: absolute; left: 0.75rem; top: 3rem; z-index: 7; margin: 0; padding: 0.625rem; border-radius: var(--radius-sm); background: oklch(0 0 0 / 0.78); color: oklch(0.92 0.08 150); font-family: var(--font-mono); font-size: 0.6875rem; white-space: pre-line; pointer-events: none; }

  .am-error { position: absolute; left: 50%; top: 50%; z-index: 9; width: min(23rem, calc(100% - 2rem)); padding: 1.125rem; display: grid; justify-items: center; gap: 0.375rem; text-align: center; border: 1px solid var(--p-edge); border-radius: var(--radius-md); background: var(--p-panel); transform: translate(-50%, -50%); color: var(--p-text); }
  .am-error h2 { margin: 0.25rem 0 0; font-size: 0.9375rem; }
  .am-error p { margin: 0; font-size: 0.8125rem; color: var(--p-muted); }
  .am-error-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; margin-top: 0.625rem; }
  .am-error-actions > * { display: inline-flex; align-items: center; gap: 0.375rem; padding: 0.5rem 0.875rem; border: 1px solid var(--p-edge); border-radius: var(--radius-sm); background: var(--p-control); color: var(--p-text); font: inherit; font-size: 0.8125rem; font-weight: 600; text-decoration: none; cursor: pointer; }
  .am-error-actions a { background: var(--p-accent); border-color: var(--p-accent); color: var(--p-on-accent); }

  .am-help { width: min(38rem, calc(100% - 2rem)); padding: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface-float, var(--surface-raised)); color: var(--text); box-shadow: var(--shadow-modal); }
  .am-help::backdrop { background: oklch(0 0 0 / 0.6); }
  .am-help-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 1rem; border-bottom: 1px solid var(--line); }
  .am-help-head h2 { margin: 0; font-size: 1rem; }
  .am-shortcuts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; padding: 1rem; }
  .am-shortcut { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.625rem; border-radius: var(--radius-sm); background: var(--surface-sunken); font-size: 0.8125rem; }
  .am-shortcut kbd { padding: 0.25rem 0.4375rem; border-radius: var(--radius-xs); border: 1px solid var(--line); background: var(--surface-raised); font-family: var(--font-mono); font-size: 0.6875rem; white-space: nowrap; }

  :global(body.player-theater .preview-split) { grid-template-columns: minmax(0, 1fr); }
  :global(.preview-canvas:has(> .am-player)) { min-height: 0; display: block; padding: 0; }

  @keyframes am-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes am-ripple { from { opacity: 0.85; transform: translate(-50%, -50%) scale(0.25); } to { opacity: 0; transform: translate(-50%, -50%) scale(1.75); } }
  @keyframes am-flash { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.9); } 18% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1.04); } }
  @keyframes am-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
  @keyframes am-toast-out { from { opacity: 1; } to { opacity: 0; transform: translateY(-8px); } }
  @media (prefers-reduced-motion: reduce) { .am-player *, .am-help * { animation-duration: 1ms !important; transition-duration: 1ms !important; } }

  @media (max-width: 52rem) { .am-desktop { display: none; } }
  @media (max-width: 40rem) {
    .am-player { aspect-ratio: 16 / 10; min-height: 11rem; }
    .am-big-play { display: none; }
    .am-controls { padding: 1rem 0.5rem 0.5rem; }
    .am-surface { gap: 0.25rem; padding: 0.375rem 0.5rem 0.5rem; }
    .am-btn { width: 2rem; height: 2rem; }
    .am-seek { width: 2.375rem; }
    .am-time { font-size: 0.6875rem; padding-inline: 0.25rem; }
    .am-panel { right: 0.5rem; bottom: 5.25rem; width: min(18.5rem, calc(100% - 1rem)); padding: 0.625rem; }
    .am-shortcuts { grid-template-columns: minmax(0, 1fr); }
    .am-topbar .am-title { display: none; }
    .am-topbar { justify-content: flex-end; }
  }
  @media (max-width: 26rem) { .am-seek { display: none; } }
</style>
