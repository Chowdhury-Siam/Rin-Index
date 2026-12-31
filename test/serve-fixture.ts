// Local verification only: synthetic Drive data, never included in the Worker or client bundles.
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import app from '../worker/index';
import { fakeDrive } from './fake-drive';
import { FOLDER_MIME } from '../shared/types';
const fake = fakeDrive();
fake.env.ROOT_LABEL = 'Fixture Drive';
fake.env.SITE_NAME = 'Rin Index · local fixture';
fake.files.push(
  { id: 'creative', name: 'Creative assets', mimeType: FOLDER_MIME, parents: ['root-id'], modifiedTime: '2026-11-25T12:00:00Z' },
  { id: 'guidelines', name: 'Brand guidelines.pdf', mimeType: 'application/pdf', parents: ['root-id'], size: '2490368', modifiedTime: '2026-11-24T12:00:00Z' },
  { id: 'readme', name: 'Getting started.md', mimeType: 'text/markdown', parents: ['root-id'], size: '8', modifiedTime: '2026-11-26T09:00:00Z' },
  { id: 'archive', name: 'Project archive.zip', mimeType: 'application/zip', parents: ['root-id'], size: '148934656', modifiedTime: '2026-11-20T09:00:00Z' },
  { id: 'long-name', name: 'A long file name to verify wrapping and row actions across narrow screens.txt', mimeType: 'text/plain', parents: ['root-id'], size: '1024', modifiedTime: '2026-11-22T09:00:00Z' }
);
globalThis.fetch = fake.fetcher;
const server = createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers(); for (const [name, value] of Object.entries(incoming.headers)) if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    const request = new Request(new URL(incoming.url || '/', 'http://' + (incoming.headers.host || '127.0.0.1:5173')), { method: incoming.method, headers, ...(!['GET', 'HEAD'].includes(incoming.method || '') ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}) } as RequestInit);
    const response = await app.fetch(request, fake.env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]).pipe(outgoing); else outgoing.end();
  } catch { outgoing.writeHead(500); outgoing.end('Fixture server failed.'); }
});
server.listen(8787, '127.0.0.1', () => process.stdout.write('Synthetic Drive fixture API on 127.0.0.1:8787\n'));
