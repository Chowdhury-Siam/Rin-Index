import {audit} from '../services/workspace';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../types';
import { FOLDER_MIME } from '../../shared/types';
import { settings } from '../settings';
import type { Context } from 'hono';
import type { DriveFile } from '../../shared/types';
import type { DriveClient } from '../services/drive-client';
import { requireFolderAccess, protectingFolder } from '../services/folder-passwords';
const media = new Hono<AppEnv>();
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
export const EXPORTS: Record<string, { mime: string; extension: string }> = {
  'application/vnd.google-apps.document': { mime: OFFICE + 'wordprocessingml.document', extension: '.docx' },
  'application/vnd.google-apps.spreadsheet': { mime: OFFICE + 'spreadsheetml.sheet', extension: '.xlsx' },
  'application/vnd.google-apps.presentation': { mime: OFFICE + 'presentationml.presentation', extension: '.pptx' },
  'application/vnd.google-apps.drawing': { mime: 'application/pdf', extension: '.pdf' },
  'application/vnd.google-apps.script': { mime: 'application/vnd.google-apps.script+json', extension: '.json' }
};
const EXPORT_EXTENSIONS: Record<string, string> = {
  ...Object.fromEntries(Object.values(EXPORTS).map(format => [format.mime, format.extension])),
  'application/vnd.oasis.opendocument.text': '.odt', 'application/vnd.oasis.opendocument.spreadsheet': '.ods',
  'application/vnd.oasis.opendocument.presentation': '.odp', 'application/rtf': '.rtf',
  'text/plain': '.txt', 'text/html': '.html', 'text/markdown': '.md', 'text/csv': '.csv', 'text/tab-separated-values': '.tsv',
  'application/zip': '.zip', 'application/epub+zip': '.epub', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/svg+xml': '.svg'
};
// Active documents run on an opaque origin, even when a visitor opens the raw URL directly. PDFs skip `sandbox`:
// Chrome refuses to show them in a sandboxed document, and its viewer runs PDF scripts outside this origin anyway.
const SANDBOX = "default-src 'none'; media-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'";
function disposition(name: string, attachment: boolean) { return `${attachment ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name).replaceAll("'", '%27')}`; }
/** Google Drive Index export choices for Workspace files, selected with `?fmt=`. */
const FORMATS: Record<string, Record<string, string>> = {
  'application/vnd.google-apps.document': { pdf: 'application/pdf', docx: OFFICE + 'wordprocessingml.document', txt: 'text/plain' },
  'application/vnd.google-apps.spreadsheet': { pdf: 'application/pdf', xlsx: OFFICE + 'spreadsheetml.sheet', csv: 'text/csv' },
  'application/vnd.google-apps.presentation': { pdf: 'application/pdf', pptx: OFFICE + 'presentationml.presentation' }
};
/**
 * Streams one Drive file to the visitor. Shared by /api/raw, Google Drive Index direct links (`/0:/path/file`)
 * and signed `/download.aspx` links, so every route applies the same rules.
 */
export async function streamFile(c: Context<AppEnv>, client: DriveClient, file: DriveFile, options: { download: boolean; fmt?: string }) {
  if (file.mimeType === FOLDER_MIME) throw new HTTPException(400, { message: 'Folders cannot be downloaded as a single file. Use Download links.' });
  if (file.capabilities?.canDownload === false) throw new HTTPException(403, { message: 'Google Drive does not allow downloading this file.' });
  const s = settings(c.env), { display } = s;
  // Streaming for the built-in player stays available; only saving the file is turned off.
  if (options.download && !c.get('admin') && ((file.mimeType.startsWith('video/') && !display.videoDownload) || (file.mimeType.startsWith('audio/') && !display.audioDownload))) throw new HTTPException(403, { message: 'Downloads are turned off for this kind of file. You can still play it here.' });
  const chosen = options.fmt ? FORMATS[file.mimeType]?.[options.fmt.toLowerCase()] : undefined;
  const format = chosen ? { mime: chosen, extension: '.' + options.fmt!.toLowerCase() } : EXPORTS[file.mimeType];
  const headers = new Headers();
  for (const name of ['Range', 'If-None-Match', 'If-Modified-Since', 'If-Range']) { const value = c.req.header(name); if (value && !format) headers.set(name, value); }
  const response = await client.request(`/files/${file.id}${format ? '/export' : ''}`, format ? { mimeType: format.mime } : { alt: 'media' }, { headers });
  if (!response.ok && response.status !== 206 && response.status !== 304) { await response.body?.cancel(); throw new HTTPException(response.status === 404 ? 404 : response.status === 403 ? 403 : 502, { message: response.status === 403 ? 'Google Drive refused this download. It may be over its download quota; try again later.' : 'Google Drive could not send this file. Try again.' }); }
  const out = new Headers();
  for (const name of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag', 'Last-Modified']) { const value = response.headers.get(name); if (value) out.set(name, value); }
  if (format) out.set('Content-Type', format.mime);
  out.set('Content-Disposition', disposition(file.name + (format?.extension || ''), options.download));
  out.set('Cache-Control', 'private, no-cache');
  out.set('Content-Security-Policy', (out.get('Content-Type')?.startsWith('application/pdf') ? '' : 'sandbox; ') + SANDBOX);
  out.set('X-Content-Type-Options', 'nosniff');
  if (s.corsDownloads) out.set('Access-Control-Allow-Origin', '*');
  if(options.download&&response.status===200&&c.req.method!=='HEAD')await audit(c,'download',file.name,Number(response.headers.get('Content-Length')||0));
  return new Response(response.body, { status: response.status, headers: out });
}
media.get('/raw/:fileId', async c => {
  const client = c.get('drive'), { file, drive, ancestors } = await client.locate(c.req.param('fileId'));
  await requireFolderAccess(c, client.forDrive(drive), ancestors);
  return streamFile(c, client, file, { download: c.req.query('download') === '1', fmt: c.req.query('fmt') });
});
media.get('/export/:fileId', async c => {
  const client = c.get('drive'), { file, drive, ancestors } = await client.locate(c.req.param('fileId'));
  await requireFolderAccess(c, client.forDrive(drive), ancestors);
  if (file.capabilities?.canDownload === false) throw new HTTPException(403, { message: 'Downloading is disabled for this file.' });
  const requested = c.req.query('mimeType') || EXPORTS[file.mimeType]?.mime || '';
  if (!file.mimeType.startsWith('application/vnd.google-apps.') || !requested || requested.length > 200 || /[\r\n]/.test(requested)) throw new HTTPException(400, { message: 'Choose an export format for a Google Workspace file.' });
  const response = await client.request(`/files/${file.id}/export`, { mimeType: requested });
  // Never pass Google's error body through; it can name internal details.
  if (!response.ok) { await response.body?.cancel(); throw new HTTPException(response.status === 404 ? 404 : response.status === 400 ? 400 : 502, { message: response.status === 400 ? 'Google Drive cannot export this file in that format.' : 'Google Drive could not export this file. Try again.' }); }
  const headers = new Headers({ 'Content-Type': requested, 'Content-Disposition': disposition(file.name + (EXPORT_EXTENSIONS[requested] || ''), true), 'Cache-Control': 'private, no-cache',
    'Content-Security-Policy': 'sandbox; ' + SANDBOX, 'X-Content-Type-Options': 'nosniff' });
  return new Response(response.body, { status: response.status, headers });
});
media.get('/thumb/:fileId', async c => {
  const client = c.get('drive'), { file, drive, ancestors } = await client.locate(c.req.param('fileId'));
  await requireFolderAccess(c, client.forDrive(drive), ancestors);
  const metadata = await client.json<{ thumbnailLink?: string }>(`/files/${file.id}`, { fields: 'thumbnailLink' });
  if (!metadata.thumbnailLink) throw new HTTPException(404, { message: 'No thumbnail is available.' });
  const url = new URL(metadata.thumbnailLink);
  if (url.protocol !== 'https:' || !(url.hostname.endsWith('.googleusercontent.com') || url.hostname.endsWith('.google.com'))) throw new HTTPException(502, { message: 'Drive returned an unexpected thumbnail host.' });
  client.count();
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new HTTPException(404, { message: 'Thumbnail is unavailable.' });
  const type = response.headers.get('Content-Type') || '';
  if (!type.startsWith('image/')) throw new HTTPException(502, { message: 'Invalid thumbnail format.' });
  // Shared caches must not keep thumbnails that a folder password protects.
  const shared = !settings(c.env).privateIndex && !await protectingFolder(client.forDrive(drive), ancestors);
  return new Response(response.body, { headers: { 'Content-Type': type, 'Cache-Control': shared ? 'public, max-age=3600' : 'private, max-age=3600', 'Content-Security-Policy': 'sandbox' } });
});
export default media;
