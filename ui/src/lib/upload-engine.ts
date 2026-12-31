import { START_CHUNK, MAX_CHUNK, CHUNK_UNIT, type UploadSession, type UploadProgress } from '../../../shared/types';
import { api, ApiError, message, request } from './api';
export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'done' | 'cancelled' | 'error';
export interface UploadJob {
  /** The drive the upload targets, fixed when it is queued so browsing elsewhere cannot redirect it. */
  id: string; file: File; path: string; drive: number; status: UploadStatus; committed: number; sent: number;
  chunkSize: number; speed: number; error: string; session?: UploadSession; overwrite?:boolean;
}
const SPEED_WINDOW = 5000;
export function nextChunk(size: number, max = MAX_CHUNK) { return Math.floor(Math.min(size * 2, max, MAX_CHUNK) / CHUNK_UNIT) * CHUNK_UNIT; }
export interface Transport {
  start(job: UploadJob, signal: AbortSignal): Promise<UploadSession>;
  chunk(job: UploadJob, blob: Blob, signal: AbortSignal, progress: (bytes: number) => void): Promise<UploadProgress>;
  status(token: string, signal?: AbortSignal): Promise<UploadProgress>;
  cancel(token: string): Promise<unknown>;
}
export function uploadTransport(base='/api/uploads'):Transport {return {
  start: (job, signal) => base==='/api/uploads'?api.uploadSession(job.file, job.path, signal, job.drive,job.overwrite):request<UploadSession>(base+'/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:job.file.name,size:job.file.size,type:job.file.type}),signal}),
  chunk(job, blob, signal, progress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', base+'/chunk'); xhr.setRequestHeader('X-Upload-Token', job.session!.token);
      xhr.setRequestHeader('Content-Range', job.file.size ? `bytes ${job.committed}-${job.committed + blob.size - 1}/${job.file.size}` : 'bytes */0');
      // Browsers derive Content-Length from this Blob; scripts cannot set that forbidden header.
      xhr.upload.onprogress = event => progress(event.loaded);
      const abort = () => xhr.abort(); signal.addEventListener('abort', abort, { once: true });
      xhr.onloadend = () => signal.removeEventListener('abort', abort);
      xhr.onload = () => { try { const data = JSON.parse(xhr.responseText); if (xhr.status === 308 || xhr.status === 200 || xhr.status === 201) resolve(data); else reject(new ApiError(data.error || 'Chunk failed.', xhr.status)); } catch { reject(new Error('Drive returned an unreadable chunk response.')); } };
      xhr.onerror = () => reject(new Error('The connection was interrupted.'));
      xhr.onabort = () => reject(new DOMException('Upload interrupted', 'AbortError'));
      if (signal.aborted) reject(new DOMException('Upload interrupted', 'AbortError')); else xhr.send(blob);
    });
  },
  status: (token, signal) => request<UploadProgress>(base+'/status', { headers: { 'X-Upload-Token': token }, signal }),
  cancel: token => request(base+'/session', { method: 'DELETE', headers: { 'X-Upload-Token': token } })
};}
const browserTransport=uploadTransport();
export class UploadEngine {
  private active = new Map<string, AbortController>();
  constructor(private jobs: () => UploadJob[], private update: (job: UploadJob) => void, private transport = browserTransport, private sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), private complete = () => {}) {}
  enqueue(files: { file: File; path: string; drive?: number;overwrite?:boolean }[]): UploadJob[] {
    const jobs = files.map(({ file, path, drive = 0,overwrite }) => ({ id: crypto.randomUUID(), file, path, drive, overwrite,status: 'queued' as const, committed: 0, sent: 0, chunkSize: START_CHUNK, speed: 0, error: '' }));
    return jobs;
  }
  private concurrency=2;
  setConcurrency(value:number){this.concurrency=Math.max(1,Math.min(4,Math.round(value)||2));this.pump();}
  pump() { for (const job of this.jobs()) { if (this.active.size >= this.concurrency) break; if (job.status === 'queued' && !this.active.has(job.id)) void this.run(job); } }
  pause(job: UploadJob) { job.status = 'paused'; job.speed = 0; job.sent = job.committed; this.active.get(job.id)?.abort('paused'); this.update(job); }
  resume(job: UploadJob) { if (this.active.has(job.id)) return; job.status = 'queued'; job.error = ''; this.update(job); this.pump(); }
  async cancel(job: UploadJob) {
    job.status = 'cancelled'; job.speed = 0; job.sent = job.committed; this.active.get(job.id)?.abort('cancelled'); this.update(job);
    if (job.session) try { await this.transport.cancel(job.session.token); job.error = ''; } catch (error) { job.error = message(error); } this.update(job);
  }
  // Speed is bytes sent over the last few seconds, across chunk boundaries. A per-chunk average swung from
  // a burst at each chunk's start to near zero while Drive confirmed the chunk.
  private samples = new Map<string, { at: number; sent: number }[]>();
  private rate(job: UploadJob) {
    const now = Date.now(), list = this.samples.get(job.id) ?? [];
    // A retry rewinds `sent` to the committed offset; earlier samples no longer apply.
    if (list.length && job.sent < list.at(-1)!.sent) list.length = 0;
    list.push({ at: now, sent: job.sent });
    while (list.length > 2 && now - list[1].at >= SPEED_WINDOW) list.shift();
    this.samples.set(job.id, list);
    const first = list[0];
    return now - first.at >= 500 ? (job.sent - first.sent) / ((now - first.at) / 1000) : job.speed;
  }
  private publish(job: UploadJob) { if (job.status === 'uploading') job.speed = this.rate(job); this.update(job); }
  private async run(job: UploadJob) {
    const controller = new AbortController(); this.active.set(job.id, controller); job.status = 'uploading'; this.publish(job);
    // Keeps the speed falling honestly while no bytes move (waiting for Drive), instead of freezing.
    const tick = setInterval(() => { if (job.status === 'uploading' && !controller.signal.aborted) this.publish(job); }, 1000);
    try {
      // A session that expired, or no longer opens after a reload or credential change, starts over.
      const status = job.session ? await this.transport.status(job.session.token, controller.signal).catch(error => { if (error instanceof ApiError && error.status === 410) return null; throw error; }) : null;
      if (status && !controller.signal.aborted) this.accept(job, status);
      if (!job.session || (!status && !controller.signal.aborted)) { job.committed = job.sent = 0; job.session = await this.transport.start(job, controller.signal); if (!controller.signal.aborted) this.publish(job); }
      if (controller.signal.aborted) {
        const current = this.jobs().find(item => item.id === job.id);
        if (current) { current.session = job.session; this.update(current); }
        if (controller.signal.reason === 'cancelled') await this.transport.cancel(job.session.token);
        return;
      }
      job.chunkSize = Math.min(job.chunkSize, job.session.maxChunk);
      let failures = 0;
      while (job.status === 'uploading') {
        const start = job.committed;
        const blob = job.file.slice(start, Math.min(start + job.chunkSize, job.file.size));
        try {
          const result = await this.transport.chunk(job, blob, controller.signal, sent => { job.sent = Math.min(job.file.size, start + sent); this.publish(job); });
          if (controller.signal.aborted) return;
          this.accept(job, result);
          if (!result.done && result.committed <= start) throw new Error('Drive did not commit this chunk.');
          if (!result.done && job.committed === start + blob.size) job.chunkSize = nextChunk(job.chunkSize, job.session.maxChunk);
          failures = 0; this.publish(job);
        } catch (error) {
          if (controller.signal.aborted) return;
          job.sent = job.committed; job.speed = 0;
          if (error instanceof ApiError && [400, 401, 403, 409, 410].includes(error.status)) throw error;
          if (++failures >= 5) throw error;
          job.error = `Connection interrupted. Checking committed bytes (retry ${failures}/5)…`; this.publish(job);
          await this.sleep(Math.min(8000, 500 * 2 ** failures));
          if (controller.signal.aborted) return;
          const status = await this.transport.status(job.session.token, controller.signal);
          if (controller.signal.aborted) return;
          this.accept(job, status);
          job.chunkSize = Math.max(START_CHUNK, Math.floor(job.chunkSize / 2 / CHUNK_UNIT) * CHUNK_UNIT);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) { job.status = error instanceof ApiError && [400, 409, 410].includes(error.status) ? 'error' : 'paused'; job.error = message(error); job.speed = 0; this.publish(job); }
    } finally { clearInterval(tick); this.samples.delete(job.id); this.active.delete(job.id); this.pump(); }
  }
  private accept(job: UploadJob, result: UploadProgress) {
    if (!Number.isSafeInteger(result.committed) || result.committed < 0 || result.committed > job.file.size || (!result.done && result.committed % CHUNK_UNIT !== 0)) throw new Error('Drive returned an invalid committed offset.');
    job.committed = result.committed; job.sent = result.committed; job.error = '';
    if (result.done) { job.status = 'done'; job.speed = 0; this.complete(); }
    this.publish(job);
  }
}
