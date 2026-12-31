import MarkdownIt from 'markdown-it';
// Raw HTML is disabled; markdown-it also rejects javascript:, vbscript: and unsafe data URLs.
const renderer = new MarkdownIt({ html: false, linkify: true, breaks: false });
export function markdown(source: string) { return renderer.render(source); }
