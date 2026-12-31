import type { DriveFile } from '../shared/types';
import type { Env } from '../worker/types';
import { FOLDER_MIME } from '../shared/types';
let sequence = 0;
export function fakeDrive() {
  const id = String(++sequence);
  const env: Env = { DRIVE_ID: 'root', DRIVE_SCOPE: 'drive', SITE_NAME: 'Test Index', ROOT_LABEL: 'My Drive', GOOGLE_CLIENT_ID: 'client-' + id, GOOGLE_CLIENT_SECRET: 'secret-' + id, GOOGLE_REFRESH_TOKEN: 'refresh-' + id, ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'test-password', ASSETS: { fetch: async () => new Response('SPA') } as unknown as Fetcher };
  const files: DriveFile[] = [
    { id: 'root-id', name: 'My Drive', mimeType: FOLDER_MIME },
    { id: 'folder-a', name: 'Projects', mimeType: FOLDER_MIME, parents: ['root-id'] },
    { id: 'file-a', name: 'notes.md', mimeType: 'text/markdown', size: '8', parents: ['folder-a'], capabilities: { canDownload: true } },
    { id: 'outside', name: 'private.txt', mimeType: 'text/plain', parents: ['outside-root'], size: '9' },
    { id: 'outside-root', name: 'Outside', mimeType: FOLDER_MIME }
  ];
  const calls: { url: URL; init: RequestInit }[] = [];
  let uploadSequence = 0;
  const sessions = new Map<string, { committed: number; total: number; parent: string; name: string; type: string; file?: DriveFile; replacement?:DriveFile }>();
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url); calls.push({ url, init });
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'access-secret', expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive' });
    if (url.pathname.includes('/upload/drive/')) {
      if (init.method === 'POST'||init.method==='PATCH') {
        const replacement=init.method==='PATCH'?files.find(f=>f.id===url.pathname.split('/').at(-1)):undefined;
        if(init.method==='PATCH'&&!replacement)return new Response(null,{status:404});
        const body = JSON.parse(String(init.body)), uploadId = 'opaque-secret-' + ++uploadSequence;
        sessions.set(uploadId, { committed: 0, total: Number(new Headers(init.headers).get('X-Upload-Content-Length')), parent: replacement?.parents?.[0]||body.parents?.[0], name: body.name, type: body.mimeType,replacement });
        return new Response(null, { status: 200, headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=' + uploadId } });
      }
      const uploadId = url.searchParams.get('upload_id') || '', session = sessions.get(uploadId);
      if (!session) return new Response(null, { status: 404 });
      if (init.method === 'DELETE') { sessions.delete(uploadId); return new Response(null, { status: 499 }); }
      const range = new Headers(init.headers).get('Content-Range') || '';
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if (match) session.committed = Number(match[2]) + 1;
      if (session.committed === session.total) {
        if(!session.file&&session.replacement){Object.assign(session.replacement,{name:session.name,size:String(session.total),mimeType:session.type});session.file=session.replacement;}
        if (!session.file) { session.file = { id: 'uploaded-' + uploadId, name: session.name, size: String(session.total), mimeType: session.type, parents: [session.parent] }; files.push(session.file); }
        return Response.json(session.file, { status: 201 });
      }
      return new Response(null, { status: 308, headers: session.committed ? { Range: `bytes=0-${session.committed - 1}` } : {} });
    }
    if (url.pathname.endsWith('/about')) return Response.json({ storageQuota: { limit: '15000000000', usage: '1000000' } });
    if (url.pathname.endsWith('/files') && init.method === 'POST') { const file = { ...JSON.parse(String(init.body)), id: 'created-' + files.length }; files.push(file); return Response.json(file); }
    if (url.pathname.endsWith('/files')) {
      const q = url.searchParams.get('q') || '';
      const parents = [...q.matchAll(/'([^']+)' in parents/g)].map(m => m[1]);
      const equal = /name = '((?:\\.|[^'])*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1');
      const contains = [...q.matchAll(/name contains '((?:\\.|[^'])*)'/g)].map(m => m[1].replace(/\\(.)/g, '$1'));
      const mime = /mimeType = '([^']+)'/.exec(q)?.[1], excludedMimes = [...q.matchAll(/mimeType != '([^']+)'/g)].map(m => m[1]), mimePart = /mimeType contains '([^']+)'/.exec(q)?.[1];
      return Response.json({ files: files.filter(f => !f.trashed && f.name !== '.password' && f.parents?.some(p => parents.includes(p)) && (!equal || f.name === equal) && contains.every(s => f.name.includes(s)) && (!mime || f.mimeType === mime) && !excludedMimes.includes(f.mimeType) && (!mimePart || f.mimeType.includes(mimePart))).map(f => ({ ...f })) });
    }
    const fileId = url.pathname.split('/files/')[1]?.split('/')[0];
    const file = files.find(f => f.id === (fileId === 'root' ? 'root-id' : fileId));
    if (!file) return Response.json({ error: 'missing' }, { status: 404 });
    if(init.method==='POST'&&url.pathname.endsWith('/copy')){const copied={...file,...JSON.parse(String(init.body)),id:'copied-'+files.length};files.push(copied);return Response.json(copied);}
    if(init.method==='DELETE'){files.splice(files.indexOf(file),1);return new Response(null,{status:204});}
    if (init.method === 'PATCH') { Object.assign(file, JSON.parse(String(init.body || '{}'))); if (url.searchParams.has('addParents')) file.parents = [url.searchParams.get('addParents')!]; return Response.json(file); }
    if (url.searchParams.get('alt') === 'media' || url.pathname.endsWith('/export')) return new Response('content!', { status: new Headers(init.headers).has('Range') ? 206 : 200, headers: { 'Content-Type': file.mimeType, 'Content-Length': '8', 'Content-Range': 'bytes 0-7/8', ETag: 'test-etag' } });
    return Response.json(file);
  };
  return { env, files, calls, fetcher: fetcher as typeof fetch };
}
