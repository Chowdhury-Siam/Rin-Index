import type { Env } from './types';
import { settings } from './settings';

const escape = (value: string) => value.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
/** Puts the site name, default theme and accent into the page before it loads, so nothing flashes. */
export function brand(env: Env, response: Response) {
  if (!(response.headers.get('Content-Type') || '').includes('text/html') || typeof HTMLRewriter === 'undefined') return response;
  const { display } = settings(env), title = escape(env.SITE_NAME || 'Rin Index');
  return new HTMLRewriter()
    .on('html', { element: el => { el.setAttribute('data-default-scheme', display.theme); el.setAttribute('style', `--brand-hue:${display.accent.hue};--tint:${display.accent.tint}`); } })
    .on('title', { element: el => { el.setInnerContent(title, { html: true }); } })
    .transform(response);
}
