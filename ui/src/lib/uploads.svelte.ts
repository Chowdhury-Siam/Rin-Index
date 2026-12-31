import { UploadEngine, type UploadJob } from './upload-engine';
import { appState, invalidateDirectory, refreshQuota, toast } from './stores.svelte';
import { currentDrive } from './api';
import type { UploadSession } from '../../../shared/types';
export const uploadQueue = $state({ jobs: [] as UploadJob[] });
export const uploads = new UploadEngine(() => uploadQueue.jobs, job => { remember(job); const i = uploadQueue.jobs.findIndex(j => j.id === job.id); if (i >= 0) uploadQueue.jobs[i] = { ...job }; }, undefined, undefined, () => { invalidateDirectory(); toast('Upload complete.'); void refreshQuota(); });

// Sessions outlive a reload: adding the same file to the same folder again continues where Drive left off.
const KEY = 'amaterasu_uploads';
const LIVE = ['queued', 'uploading', 'paused'];
const principal = () => appState.config?.admin ? 'admin' : appState.config?.viewer ? 'user:' + appState.config.viewer : 'anonymous';
const jobOwners = new Map<string,string>();
export function resetUploadQueue() {
  for (const job of uploadQueue.jobs) if (job.status === 'uploading' || job.status === 'queued') uploads.pause(job);
  uploadQueue.jobs = [];
}
const fingerprint = (job: UploadJob) => [...((jobOwners.get(job.id) || principal()) === 'admin' ? [] : [jobOwners.get(job.id) || principal()]), job.drive, job.path, job.file.name, job.file.size, job.file.lastModified].join('|');
function saved(): Record<string, UploadSession & { at: number }> { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function remember(job: UploadJob) {
  const all = saved(), key = fingerprint(job), keep = !!job.session && LIVE.includes(job.status);
  if (keep ? all[key]?.token === job.session!.token : !(key in all)) return;
  if (keep) all[key] = { ...job.session!, at: Date.now() }; else delete all[key];
  // The Worker accepts a session for seven days.
  for (const [k, v] of Object.entries(all)) if (Date.now() - v.at > 6 * 86_400_000) delete all[k];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Resuming after a reload is optional. */ }
}
export function enqueue(files: { file: File; path: string; drive?: number }[]) {
  const all = saved(), jobs = uploads.enqueue(files.map(f => ({ drive: currentDrive(), ...f })));
  for (const job of jobs) {
    jobOwners.set(job.id, principal());
    const found = all[fingerprint(job)];
    // A session already running in this tab is never shared by a second copy of the file.
    if (found && !uploadQueue.jobs.some(j => j.session?.token === found.token && LIVE.includes(j.status))) job.session = { token: found.token, chunkSize: found.chunkSize, maxChunk: found.maxChunk, total: found.total };
  }
  uploadQueue.jobs.push(...jobs); uploads.pump();
}
