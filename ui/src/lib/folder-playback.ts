import type { DriveFile, DriveListResponse } from '../../../shared/types';

export type FolderOrder = { sort: 'name' | 'size' | 'modifiedTime'; dir: 'asc' | 'desc' };

export function folderOrder(sort: string | null, dir: string | null): FolderOrder {
  return { sort: sort === 'size' || sort === 'modifiedTime' ? sort : 'name', dir: dir === 'desc' ? 'desc' : 'asc' };
}

/** Never wrap to the first video if the current file is absent or is the last one. */
export function nextVideo(files: DriveFile[], current: string): DriveFile | null {
  const at = files.findIndex(file => file.id === current);
  if (at < 0) return null;
  return files.slice(at + 1).find(file => file.mimeType.startsWith('video/')) ?? null;
}

/** Drive already sorts the pages. Fetch through the current video and its successor,
 * without re-sorting individual pages or stopping at a page boundary. */
export async function videoSiblings(current: string, load: (pageToken: string) => Promise<DriveListResponse>, signal: AbortSignal) {
  const files: DriveFile[] = [], seen = new Set<string>(), pages = new Set<string>();
  let pageToken = '';
  do {
    if (signal.aborted) return [];
    if (pages.has(pageToken)) break;
    pages.add(pageToken);
    const page = await load(pageToken);
    if (signal.aborted) return [];
    for (const file of page.files) {
      if (!seen.has(file.id)) { seen.add(file.id); files.push(file); }
    }
    if (nextVideo(files, current)) break;
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return files;
}
