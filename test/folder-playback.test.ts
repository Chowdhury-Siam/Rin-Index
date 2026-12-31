import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folderOrder, nextVideo, videoSiblings } from '../ui/src/lib/folder-playback';
import type { DriveFile, DriveListResponse } from '../shared/types';

const video = (id: string): DriveFile => ({ id, name: id + '.mp4', mimeType: 'video/mp4' });
const other = { id: 'notes', name: 'notes.txt', mimeType: 'text/plain' };

test('next video follows the server listing order, skipping non-video files and never wrapping', () => {
  for (const ids of [['a', 'b', 'c'], ['c', 'a', 'b'], ['b', 'c', 'a']]) {
    const list = [video(ids[0]), other, video(ids[1]), video(ids[2])];
    assert.equal(nextVideo(list, ids[0])?.id, ids[1]);
    assert.equal(nextVideo(list, ids[1])?.id, ids[2]);
    assert.equal(nextVideo(list, ids[2]), null);
    assert.equal(nextVideo(list, 'missing'), null);
  }
  assert.deepEqual(folderOrder('size', 'desc'), { sort: 'size', dir: 'desc' });
  assert.deepEqual(folderOrder('modifiedTime', 'asc'), { sort: 'modifiedTime', dir: 'asc' });
  assert.deepEqual(folderOrder('invalid', 'invalid'), { sort: 'name', dir: 'asc' });
});

test('ordered siblings find the next video even when current and successor are on later pages', async () => {
  const pages: Record<string, DriveListResponse> = {
    '': { files: [video('earlier')], nextPageToken: 'p2' },
    p2: { files: [video('current'), other], nextPageToken: 'p3' },
    p3: { files: [other, video('next')], nextPageToken: 'p4' },
    p4: { files: [video('later')] }
  };
  const requests: string[] = [];
  const files = await videoSiblings('current', async key => { requests.push(key); return pages[key]; }, new AbortController().signal);
  assert.deepEqual(requests, ['', 'p2', 'p3']);
  assert.equal(nextVideo(files, 'current')?.id, 'next');
  assert.equal(files.filter(f => f.id === other.id).length, 1);
});

test('ordered siblings stop safely at the last page or abort without using stale results', async () => {
  const controller = new AbortController();
  const list = await videoSiblings('last', async () => ({ files: [video('last')] }), controller.signal);
  assert.equal(nextVideo(list, 'last'), null);
  const cancelled = await videoSiblings('last', async () => { controller.abort(); return { files: [video('last'), video('next')], nextPageToken: 'p2' }; }, controller.signal);
  assert.deepEqual(cancelled, []);
});
