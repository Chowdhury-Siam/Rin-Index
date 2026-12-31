<script lang="ts">
  import type { DriveFile } from '../../../shared/types';
  import { FOLDER_MIME } from '../../../shared/types';
  import Icon, { fileIcon } from './Icon.svelte';
  import CopyButton from './CopyButton.svelte';
  import FileActions from './FileActions.svelte';
  import Checkbox from './Checkbox.svelte';
  import { bytes, date } from '../lib/format';
  import { itemUrl, downloadUrl, canDownload, canWrite } from '../lib/api';
  import { appState } from '../lib/stores.svelte';
  import { folderOrder } from '../lib/folder-playback';
  function previewHref(file: DriveFile, sort: string, dir: string) {
    const href = itemUrl(file);
    if (!sort || !file.mimeType.startsWith('video/')) return href;
    const url = new URL(href, location.origin), order = folderOrder(sort, dir);
    url.searchParams.set('sort', order.sort); url.searchParams.set('dir', order.dir);
    if (file.path) url.searchParams.set('id', file.id);
    return url.pathname + url.search;
  }
  let { files, grid = false, selected = [], onselect, onmanage, manageable = false, sort = '', dir = 'asc', onsort }: { files: DriveFile[]; grid?: boolean; selected?: string[]; onselect?: (id: string) => void; onmanage?: (action: 'rename' | 'move' | 'trash', file: DriveFile) => void; manageable?: boolean; sort?: string; dir?: string; onsort?: (field: string) => void } = $props();
  const showSize = $derived(appState.config?.display?.showSizes !== false), showDate = $derived(appState.config?.display?.showModified !== false);
</script>
<div class:files-grid={grid} class:files-list={!grid} class:can-manage={manageable} class:no-size={!showSize} class:no-date={!showDate}>
  {#if !grid}<div class="file-columns" aria-hidden={!onsort}><span></span>{#each [['name', 'Name'], ...(showSize ? [['size', 'Size']] : []), ...(showDate ? [['modifiedTime', 'Modified']] : [])] as [field, label] (field)}{#if onsort}<button type="button" class="column-sort" class:active={sort === field} aria-label={'Sort by ' + label.toLowerCase() + (sort === field ? (dir === 'asc' ? ', now ascending' : ', now descending') : '')} onclick={() => onsort?.(field)}>{label}{#if sort === field}<span aria-hidden="true">{dir === 'asc' ? '↑' : '↓'}</span>{/if}</button>{:else}<span>{label}</span>{/if}{/each}<span>Actions</span></div>{/if}
  <ul class="rows" aria-label="Files">
    {#each files as file (file.id)}
      {@const folder = file.mimeType === FOLDER_MIME}
      {@const href = previewHref(file, sort, dir)}
      <li class="row card file-row" class:is-selected={selected.includes(file.id)}>
        {#if onselect}<Checkbox class="file-select" label={'Select ' + file.name} checked={selected.includes(file.id)} onchange={() => onselect?.(file.id)} />{:else}<span class="check-spacer"></span>{/if}
        <a class="file-identity" {href}><span class="tile file-tile">{#if grid && file.mimeType.startsWith('image/')}<img src={'/api/thumb/' + file.id} alt="" loading="lazy" onerror={(e) => (e.currentTarget as HTMLImageElement).style.display = 'none'} />{/if}<Icon name={fileIcon(file.mimeType, file.name)} size={grid ? 30 : 20} /></span><span class="row-main"><span class="row-title truncate" title={file.name}>{file.name}</span>{#if grid}<span class="row-note">{folder ? 'Folder' : showSize ? bytes(file.size) : ''}</span>{/if}</span></a>
        {#if showSize}<span class="file-size numeric">{folder ? bytes(file.folderSize) : bytes(file.size)}</span>{/if}{#if showDate}<time class="file-date numeric" datetime={file.modifiedTime}>{date(file.modifiedTime)}</time>{/if}
        <FileActions {file} {manageable} {onmanage} />
        <div class="row-actions"><a class="btn btn-icon" {href} title={folder ? 'Open folder' : 'Preview file'} aria-label={(folder ? 'Open ' : 'Preview ') + file.name}><Icon name={folder ? 'chevron' : 'eye'} size={16} /></a>{#if canDownload(file, appState.config)}<a class="btn btn-icon" href={downloadUrl(file)} download title="Download" aria-label={'Download ' + file.name}><Icon name="download" size={16} /></a>{/if}<CopyButton compact value={location.origin + href} label={'Copy share link for ' + file.name} />{#if manageable && onmanage}{#if canWrite(appState.config, 'rename') && file.capabilities?.canRename !== false}<button class="btn-icon" type="button" title="Rename" aria-label={'Rename ' + file.name} onclick={() => onmanage?.('rename', file)}><Icon name="pencil" size={16} /></button>{/if}{#if canWrite(appState.config, 'move')}<button class="btn-icon" type="button" title="Move" aria-label={'Move ' + file.name} onclick={() => onmanage?.('move', file)}><Icon name="move" size={16} /></button>{/if}{#if canWrite(appState.config, 'trash')}<button class="btn-icon danger-text" type="button" title="Move to trash" aria-label={'Move ' + file.name + ' to trash'} onclick={() => onmanage?.('trash', file)}><Icon name="trash" size={16} /></button>{/if}{/if}</div>
      </li>
    {/each}
  </ul>
</div>
