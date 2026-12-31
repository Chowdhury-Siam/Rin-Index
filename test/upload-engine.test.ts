import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UploadEngine, nextChunk, type UploadJob, type Transport } from '../ui/src/lib/upload-engine';
import { START_CHUNK, MAX_CHUNK, CHUNK_UNIT } from '../shared/types';
import { markdown } from '../ui/src/lib/markdown';
const waitFor = async (predicate: () => boolean) => { for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(r => setTimeout(r, 2)); } assert.fail('Timed out waiting for upload state.'); };
function harness(transport: Transport) {
  let jobs: UploadJob[] = [];
  const engine = new UploadEngine(() => jobs, job => { const i = jobs.findIndex(j => j.id === job.id); if (i >= 0) jobs[i] = { ...job }; }, transport, async () => {});
  const add = (size: number) => { const file = { name: 'large.bin', size, type: 'application/octet-stream', slice: (start: number, end: number) => ({ size: end - start }) } as File; jobs.push(...engine.enqueue([{ file, path: '/' }])); return jobs.at(-1)!; };
  return { engine, add, jobs: () => jobs };
}
test('adaptive chunks double 16 → 32 → 64 → 95 MiB, stay aligned and finish the remainder', async () => {
  assert.equal(nextChunk(64 * 1024 ** 2), MAX_CHUNK); assert.equal(MAX_CHUNK % CHUNK_UNIT, 0); assert.ok(MAX_CHUNK < 100_000_000);
  const sizes: number[] = [];
  const h = harness({ start: async ({ file }) => ({ token: 'opaque', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }), chunk: async (job, blob) => { sizes.push(blob.size); return { committed: job.committed + blob.size, done: job.committed + blob.size === job.file.size }; }, status: async () => ({ done: false, committed: 0 }), cancel: async () => {} });
  h.add(START_CHUNK + 32 * 1024 ** 2 + 64 * 1024 ** 2 + MAX_CHUNK + 1); h.engine.pump();
  await waitFor(() => h.jobs()[0].status === 'done');
  assert.deepEqual(sizes, [16, 32, 64, 95].map(n => n * 1024 ** 2).concat(1));
});
test('pause aborts the active chunk and resume queries Drive before continuing the same session', async () => {
  let starts = 0, statuses = 0, chunks = 0;
  const h = harness({ start: async ({ file }) => { starts++; return { token: 'same', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }; }, chunk: async (job, blob, signal) => { chunks++; if (chunks === 1) return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Paused', 'AbortError')))); return { committed: job.committed + blob.size, done: true }; }, status: async () => { statuses++; return { committed: START_CHUNK, done: false }; }, cancel: async () => {} });
  h.add(START_CHUNK * 2); h.engine.pump(); await waitFor(() => chunks === 1);
  h.engine.pause(h.jobs()[0]); await new Promise(r => setTimeout(r, 5));
  assert.equal(h.jobs()[0].status, 'paused'); h.engine.resume(h.jobs()[0]);
  await waitFor(() => h.jobs()[0].status === 'done'); assert.equal(starts, 1); assert.equal(statuses, 1);
});
test('retry reconciles committed bytes and never double counts failed in-flight bytes', async () => {
  let attempts = 0;
  const offsets: number[] = [];
  const h = harness({ start: async ({ file }) => ({ token: 'same', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }), chunk: async (job, blob, _signal, progress) => { offsets.push(job.committed); if (++attempts === 1) { progress(blob.size); throw new Error('network'); } return { committed: job.committed + blob.size, done: true }; }, status: async () => ({ committed: CHUNK_UNIT, done: false }), cancel: async () => {} });
  h.add(START_CHUNK); h.engine.pump(); await waitFor(() => h.jobs()[0].status === 'done');
  assert.deepEqual(offsets, [0, CHUNK_UNIT]); assert.equal(h.jobs()[0].sent, START_CHUNK);
});
test('cancel closes the upload session; empty files complete with an empty chunk', async () => {
  let cancelled = 0, chunks = 0;
  const h = harness({ start: async ({ file }) => ({ token: 'same', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }), chunk: async () => { chunks++; return { committed: 0, done: true }; }, status: async () => ({ committed: 0, done: false }), cancel: async () => { cancelled++; } });
  const job = h.add(0); h.engine.pump(); await waitFor(() => h.jobs()[0].status === 'done'); assert.equal(chunks, 1);
  await h.engine.cancel({ ...job, session: { token: 'same', total: 0, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK } }); assert.equal(cancelled, 1);
});
test('markdown renders text safely and blocks active HTML and script URLs', () => {
  const html = markdown('<script>alert(1)</script>\n[click](javascript:alert(1))\n![x](data:text/html;base64,abc)\n**hello**');
  assert.ok(!html.includes('<script>')); assert.ok(!html.includes('href="javascript:')); assert.ok(!html.includes('src="data:text/html')); assert.ok(html.includes('<strong>hello</strong>'));
});

test('a late upload-status response cannot undo Pause or Cancel', async () => {
  for (const action of ['pause', 'cancel'] as const) {
    let resolveStatus!: (value: { done: boolean; committed: number }) => void;
    const h = harness({
      start: async ({ file }) => ({ token: 'same', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }),
      chunk: async () => { throw new Error('Connection interrupted.'); },
      status: async () => new Promise(resolve => resolveStatus = resolve),
      cancel: async () => {}
    });
    h.add(START_CHUNK); h.engine.pump(); await waitFor(() => !!resolveStatus);
    await h.engine[action](h.jobs()[0]);
    resolveStatus({ done: false, committed: CHUNK_UNIT });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(h.jobs()[0].status, action === 'pause' ? 'paused' : 'cancelled');
    assert.equal(h.jobs()[0].committed, 0);
  }
});
test('a restored session continues from Drive’s offset; an expired one starts a fresh session', async () => {
  for (const expired of [false, true]) {
    let starts = 0; const offsets: number[] = [];
    const h = harness({ start: async ({ file }) => { starts++; return { token: 'fresh', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }; },
      chunk: async (job, blob) => { offsets.push(job.committed); return { committed: job.committed + blob.size, done: job.committed + blob.size === job.file.size }; },
      status: async () => { if (expired) throw new (await import('../ui/src/lib/api')).ApiError('expired', 410); return { committed: START_CHUNK, done: false }; }, cancel: async () => {} });
    const job = h.add(START_CHUNK * 2); job.session = { token: 'restored', total: START_CHUNK * 2, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK };
    h.engine.pump(); await waitFor(() => h.jobs()[0].status === 'done');
    assert.equal(starts, expired ? 1 : 0); assert.deepEqual(offsets, expired ? [0, START_CHUNK] : [START_CHUNK]);
  }
});
test('an upload starts in the drive it was queued for', async () => {
  const drives: number[] = [];
  let jobs: UploadJob[] = [];
  const engine = new UploadEngine(() => jobs, job => { const i = jobs.findIndex(j => j.id === job.id); if (i >= 0) jobs[i] = { ...job }; }, { start: async job => { drives.push(job.drive); return { token: 't', total: 0, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }; }, chunk: async () => ({ committed: 0, done: true }), status: async () => ({ committed: 0, done: false }), cancel: async () => {} }, async () => {});
  jobs = engine.enqueue([{ file: { name: 'a', size: 0, slice: () => ({ size: 0 }) } as unknown as File, path: '/', drive: 2 }]);
  engine.pump(); await waitFor(() => jobs[0].status === 'done');
  assert.deepEqual(drives, [2]);
});
test('upload speed is a rolling rate that does not spike or collapse at chunk boundaries', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const speeds: number[] = [], steady = START_CHUNK / 2; // bytes per second
  const h = harness({ start: async ({ file }) => ({ token: 't', total: file.size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK }),
    chunk: async (job, blob, _signal, progress) => {
      // A steady link: each chunk takes time in proportion to its size, and the next chunk's first progress event arrives at once.
      progress(CHUNK_UNIT); speeds.push(h.jobs()[0].speed);
      t.mock.timers.tick(blob.size / steady * 1000); progress(blob.size); speeds.push(h.jobs()[0].speed);
      return { committed: job.committed + blob.size, done: job.committed + blob.size === job.file.size };
    }, status: async () => ({ committed: 0, done: false }), cancel: async () => {} });
  h.add(START_CHUNK * 3); h.engine.pump(); await waitFor(() => h.jobs()[0].status === 'done');
  for (const speed of speeds.slice(1)) assert.ok(speed > steady * 0.5 && speed < steady * 1.5, `speed ${speed} vs ${steady}`);
});
