// The settings block at the top of a generated worker.js, in Google Drive Index's authConfig style:
// every setting present, real true/false, numbers and lists, and a short note at the end of each line.
// Every default here behaves exactly like leaving the setting out (toEnv turns "" and [] into "not set").

type Value = string | number | boolean | unknown[] | Record<string, unknown>;
const groups: { title: string; fields: [string, Value, string][] }[] = [
  { title: 'Google Drive connection', fields: [
    ['GOOGLE_CLIENT_ID', '', 'OAuth client ID'],
    ['GOOGLE_CLIENT_SECRET', '', 'OAuth client secret. Keep private'],
    ['GOOGLE_REFRESH_TOKEN', '', 'Refresh token. Keep private'],
    ['GOOGLE_SERVICE_ACCOUNT', '', 'Service account key { ... }, used instead of the three values above'],
    ['DRIVE_SCOPE', 'readonly', '"readonly" to browse, "drive" to allow uploads and changes']
  ] },
  { title: 'Drives and folders', fields: [
    ['DRIVE_ID', '', 'One folder or shared drive ID; "root" or "" means My Drive. Ignored when DRIVES has entries'],
    ['DRIVES', [], 'Several drives: { id: "...", name: "..." } per drive, up to 25'],
    ['ROOT_LABEL', '', 'Name of your drive, or of the overview when there are several'],
    ['SEARCH_ALL_DRIVES', false, 'Offer an "Every drive" search']
  ] },
  { title: 'Appearance', fields: [
    ['SITE_NAME', 'Rin Index', 'Website name'],
    ['DEFAULT_THEME', 'dark', 'dark | light | system'],
    ['THEME_ACCENT', 'neutral', 'neutral | blue | violet | rose | amber | green | teal'],
    ['SHOW_FILE_SIZE', true, 'File and folder sizes'],
    ['SHOW_MODIFIED', true, 'Last modified dates'],
    ['SHOW_QUOTA', true, 'Storage usage for visitors'],
    ['RENDER_README', true, "Show a folder's README.md below its files"],
    ['RENDER_HEAD_MD', true, "Show a folder's HEAD.md above its files"],
    ['HIDE_FOOTER', false, 'Hide the whole footer'],
    ['FOOTER_TEXT', '', 'Your name or company in the footer'],
    ['FOOTER_LINK', '', 'Web address for the footer name'],
    ['CONTACT_LINK', '', 'Contact web address or email'],
    ['SHOW_CREDIT', true, 'Powered by credit']
  ] },
  { title: 'Administrator', fields: [
    ['ADMIN_USERNAME', 'admin', 'Admin sign-in name'],
    ['ADMIN_PASSWORD', '', 'Admin password, 12+ characters. Keep private. "" turns password sign-in off']
  ] },
  { title: 'Visitor access and Google sign-in', fields: [
    ['INDEX_PUBLIC', true, 'false = visitors must sign in'],
    ['INDEX_USERS', [], 'Visitor accounts: { username: "...", password: "..." } each. Keep private'],
    ['PROTECT_FILE_LINK', false, 'File links need a sign-in too'],
    ['SESSION_DAYS', 0, 'Days to stay signed in; 0 = 8 hours, up to 90'],
    ['GOOGLE_LOGIN', false, 'Google sign-in for the accounts below'],
    ['GOOGLE_LOGIN_USERS', '', 'Visitor emails or @domains, comma separated'],
    ['ADMIN_EMAILS', '', 'Administrator Google emails, comma separated'],
    ['LOGIN_CLIENT_ID', '', 'Sign-in client ID, needed with a service account'],
    ['LOGIN_CLIENT_SECRET', '', 'Sign-in client secret. Keep private']
  ] },
  { title: 'Downloads and troubleshooting', fields: [
    ['DISABLE_VIDEO_DOWNLOAD', false, 'Hide video downloads; playback still works'],
    ['DISABLE_AUDIO_DOWNLOAD', false, 'Hide audio downloads; playback still works'],
    ['DOWNLOAD_ORIGIN', '', 'Second Worker for downloads, https://...'],
    ['DEBUG', false, 'Write error details to Cloudflare logs']
  ] },
  { title: 'Google Drive Index options', fields: [
    ['FOLDER_PASSWORDS', false, 'A .password file locks its folder and everything inside'],
    ['FILES_PAGE_SIZE', 100, 'Items per folder page, 10 to 1000'],
    ['SEARCH_PAGE_SIZE', 100, 'Search results per page, 10 to 1000'],
    ['LINK_EXPIRY_DAYS', 7, 'Days a /download.aspx link works, 1 to 365'],
    ['LINK_IP_LOCK', false, 'Download links only work from the IP they were made for'],
    ['DISABLE_ANONYMOUS_DOWNLOAD', false, 'On a private index, download links need a sign-in too'],
    ['CORS_DOWNLOADS', false, 'Let other websites fetch files'],
    ['DIRECT_LINK_PROTECTION', false, 'File links only work when opened from this site'],
    ['BLOCKED_REGIONS', '', 'Country codes to refuse, comma separated, e.g. "CN,RU"'],
    ['BLOCKED_ASNS', '', 'Network (ASN) numbers to refuse, comma separated']
  ] }
];
const JSON_KEYS = new Set(['DRIVES', 'INDEX_USERS', 'GOOGLE_SERVICE_ACCOUNT']);

/** The Worker reads text settings: true/false and numbers become text, lists and objects become JSON, "" and [] mean not set. */
export function toEnv(config: Record<string, unknown>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(config)) {
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) continue;
    env[key] = typeof value === 'string' ? value : typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  return env;
}

/** A supplied text setting, in the form its default has. */
function typed(key: string, text: string, fallback: Value): Value {
  if (JSON_KEYS.has(key)) { try { return JSON.parse(text); } catch { return text; } }
  if (typeof fallback === 'boolean' && (text === 'true' || text === 'false')) return text === 'true';
  if (typeof fallback === 'number' && /^\d+$/.test(text)) return Number(text);
  return text;
}

const name = (key: string) => /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
/** JavaScript for a value: short objects on one line, longer ones one entry per line. */
function literal(value: unknown, indent: string): string {
  if (Array.isArray(value)) return value.length ? '[\n' + value.map(item => indent + '  ' + literal(item, indent + '  ') + ',').join('\n') + '\n' + indent + ']' : '[]';
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    const inline = entries.map(([k, v]) => name(k) + ': ' + JSON.stringify(v)).join(', ');
    if (entries.every(([, v]) => typeof v !== 'object' || v === null) && inline.length <= 80) return '{ ' + inline + ' }';
    return '{\n' + entries.map(([k, v]) => indent + '  ' + name(k) + ': ' + literal(v, indent + '  ') + ',').join('\n') + '\n' + indent + '}';
  }
  return JSON.stringify(value);
}

/** The settings object, with the same meaning for the Worker as `config`. */
export function configSource(config: Record<string, string>): string {
  // Public unless the supplied settings already make the index private (worker/settings.ts `privateIndex`; the tests compare both).
  const viewers = config.INDEX_PASSWORD || (typed('INDEX_USERS', config.INDEX_USERS || '[]', []) as unknown[]).length || (config.GOOGLE_LOGIN === 'true' && config.GOOGLE_LOGIN_USERS);
  const defaults: Record<string, Value> = { INDEX_PUBLIC: config.INDEX_PUBLIC !== 'false' && (config.INDEX_PUBLIC === 'true' || !viewers) };
  const lines = ['{'], remaining = new Set(Object.keys(config));
  for (const group of groups) {
    lines.push('', `  // ── ${group.title} ${'─'.repeat(Math.max(3, 60 - group.title.length))}`);
    for (const [key, fallback, note] of group.fields) {
      const value = Object.hasOwn(config, key) ? typed(key, config[key], fallback) : defaults[key] ?? fallback;
      const [first, ...rest] = `${name(key)}: ${literal(value, '  ')},`.split('\n');
      lines.push(('  ' + first).padEnd(42) + ' // ' + note, ...rest);
      remaining.delete(key);
    }
  }
  if (remaining.size) {
    lines.push('', '  // ── Additional settings ' + '─'.repeat(41));
    for (const key of remaining) lines.push(`  ${name(key)}: ${JSON.stringify(config[key])},`);
  }
  lines.push('}');
  return lines.join('\n');
}
