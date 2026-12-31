<script lang="ts" module>
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import Volume1 from '@lucide/svelte/icons/volume-1';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import Maximize from '@lucide/svelte/icons/maximize';
  import Minimize from '@lucide/svelte/icons/minimize';
  import Captions from '@lucide/svelte/icons/captions';
  import Settings from '@lucide/svelte/icons/settings';
  import Languages from '@lucide/svelte/icons/languages';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Theater from '@lucide/svelte/icons/rectangle-horizontal';
  import Help from '@lucide/svelte/icons/circle-question-mark';
  import Pip from '@lucide/svelte/icons/picture-in-picture-2';
  import Repeat from '@lucide/svelte/icons/repeat';
  import Gauge from '@lucide/svelte/icons/gauge';
  import Minus from '@lucide/svelte/icons/minus';
  import Link from '@lucide/svelte/icons/link';
  import More from '@lucide/svelte/icons/ellipsis';
  import Folder from '@lucide/svelte/icons/folder';
  import File from '@lucide/svelte/icons/file';
  import Search from '@lucide/svelte/icons/search';
  import Upload from '@lucide/svelte/icons/upload';
  import Download from '@lucide/svelte/icons/download';
  import Shield from '@lucide/svelte/icons/shield';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Move from '@lucide/svelte/icons/folder-input';
  import Grid from '@lucide/svelte/icons/layout-grid';
  import List from '@lucide/svelte/icons/list';
  import Image from '@lucide/svelte/icons/image';
  import Film from '@lucide/svelte/icons/film';
  import Music from '@lucide/svelte/icons/music-2';
  import Code from '@lucide/svelte/icons/file-code-2';
  import Eye from '@lucide/svelte/icons/eye';
  import Alert from '@lucide/svelte/icons/circle-alert';
  import Drive from '@lucide/svelte/icons/hard-drive';
  import Command from '@lucide/svelte/icons/command';
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import Refresh from '@lucide/svelte/icons/refresh-cw';
  import Logout from '@lucide/svelte/icons/log-out';
  import Archive from '@lucide/svelte/icons/file-archive';
  import FileText from '@lucide/svelte/icons/file-text';
  import Spreadsheet from '@lucide/svelte/icons/file-spreadsheet';
  import Slides from '@lucide/svelte/icons/presentation';
  import SkipBack from '@lucide/svelte/icons/skip-back';
  import SkipForward from '@lucide/svelte/icons/skip-forward';
  import ListMusic from '@lucide/svelte/icons/list-music';
  export const icons = { minus: Minus, link: Link, more: More, folder: Folder, file: File, search: Search, upload: Upload, download: Download, shield: Shield, sun: Sun, moon: Moon, chevron: ChevronRight, 'chevron-down': ChevronDown, back: ArrowLeft, plus: Plus, x: X, check: Check, copy: Copy, trash: Trash, pencil: Pencil, move: Move, grid: Grid, list: List, image: Image, film: Film, music: Music, code: Code, eye: Eye, alert: Alert, drive: Drive, command: Command, pause: Pause, play: Play, refresh: Refresh, logout: Logout, archive: Archive, 'file-text': FileText, spreadsheet: Spreadsheet, slides: Slides, 'skip-back': SkipBack, 'skip-forward': SkipForward, playlist: ListMusic, 'volume': Volume2, 'volume-low': Volume1, 'muted': VolumeX, 'maximize': Maximize, 'minimize': Minimize, 'captions': Captions, 'settings': Settings, 'languages': Languages, 'rewind': RotateCcw, 'forward': RotateCw, 'theater': Theater, 'help': Help, 'pip': Pip, 'repeat': Repeat, 'gauge': Gauge };
  export type IconName = keyof typeof icons;
  /** File icons by type, like Google Drive Index's (archives, PDFs, Docs, Sheets, Slides, code, media). */
  export function fileIcon(mime: string, name = ''): IconName {
    const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() || '';
    if (mime.endsWith('.folder')) return 'folder';
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/') || ['mkv', 'mp4', 'webm', 'avi', 'mov', 'm4v', 'ts', 'flv', 'wmv'].includes(ext)) return 'film';
    if (mime.startsWith('audio/') || ['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'opus'].includes(ext)) return 'music';
    if (mime === 'application/vnd.google-apps.spreadsheet' || ['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'spreadsheet';
    if (mime === 'application/vnd.google-apps.presentation' || ['ppt', 'pptx', 'odp'].includes(ext)) return 'slides';
    if (mime === 'application/pdf' || mime === 'application/vnd.google-apps.document' || ['pdf', 'doc', 'docx', 'odt', 'rtf', 'epub'].includes(ext)) return 'file-text';
    if (/zip|rar|7z|tar|gzip|compressed|archive/.test(mime) || ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'].includes(ext)) return 'archive';
    if (/text|json|javascript|xml|yaml/.test(mime) || ['md', 'py', 'rs', 'go', 'ts', 'js', 'java', 'c', 'cpp', 'h', 'php', 'rb', 'sh', 'css', 'html', 'json', 'srt', 'vtt', 'ass'].includes(ext)) return 'code';
    return 'file';
  }
</script>
<script lang="ts">
  let { name = 'file', size = 18, class: className = '' }: { name?: IconName; size?: number; class?: string } = $props();
  const Glyph = $derived(icons[name]);
</script>
<Glyph {size} strokeWidth={1.75} aria-hidden="true" class="svg-icon {className}" />
