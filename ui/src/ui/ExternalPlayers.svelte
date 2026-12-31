<script lang="ts">
  import {t} from '../lib/i18n.svelte';
  import Icon from './Icon.svelte';
  import { toast } from '../lib/stores.svelte';
  /** Google Drive Index's "open in another app" menu for video and audio. */
  let { url, name }: { url: string; name: string } = $props();
  const intent = (pkg: string) => `intent:${url}#Intent;package=${pkg};type=video/any;S.title=${encodeURIComponent(name)};end`;
  const players = $derived([
    { label: 'VLC', href: 'vlc://' + url, note: 'Desktop and mobile' },
    { label: 'PotPlayer', href: 'potplayer://' + url, note: 'Windows' },
    { label: 'IINA', href: 'iina://weblink?url=' + encodeURIComponent(url), note: 'macOS' },
    { label: 'nPlayer', href: 'nplayer-' + url, note: 'iOS and Android' },
    { label: 'MX Player', href: intent('com.mxtech.videoplayer.ad'), note: 'Android' },
    { label: 'MX Player Pro', href: intent('com.mxtech.videoplayer.pro'), note: 'Android' },
    { label: 'mpv', href: intent('is.xyz.mpv'), note: 'Android' },
    { label: '1DM', href: intent('idm.internet.download.manager'), note: 'Android download manager' }
  ]);
  async function copy() { try { await navigator.clipboard.writeText(url); toast('Stream link copied. Paste it into any player’s “Open network stream”.'); } catch { toast('Copy failed. Select the link and copy it.', 'info'); } }
</script>
<details class="external-players">
  <summary class="btn btn-quiet"><Icon name="play" size={16} />{t("Open in another app")}<Icon name="chevron-down" size={14} /></summary>
  <div class="external-list">
    {#each players as player (player.label)}<a href={player.href}><strong>{player.label}</strong><span class="small muted">{player.note}</span></a>{/each}
    <button type="button" class="btn-quiet" onclick={copy}><Icon name="copy" size={16} />{t("Copy stream link")}</button>
  </div>
  <p class="small muted">{t("Your browser asks before opening an app. If nothing happens, copy the stream link into the player.")}</p>
</details>
