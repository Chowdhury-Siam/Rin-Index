import {currentLanguage} from './i18n';
export function bytes(value: string | number | null | undefined) {
  if (value == null || value === '') return '–';
  const size = Number(value); if (!Number.isFinite(size) || size < 0) return '–'; if (!size) return '0 B';
  const unit = Math.min(4, Math.max(0, Math.floor(Math.log(size) / Math.log(1024))));
  return new Intl.NumberFormat(currentLanguage(), { maximumFractionDigits: unit ? 1 : 0 }).format(size / 1024 ** unit) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit];
}
export function date(value?: string) { const time = value ? new Date(value) : null; return time && Number.isFinite(time.getTime()) ? new Intl.DateTimeFormat(currentLanguage(), { dateStyle: 'medium' }).format(time) : '–'; }
export function duration(seconds: number) { if (!Number.isFinite(seconds) || seconds < 0) return '–'; const minutes = Math.floor(seconds / 60); return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : minutes ? `${minutes}m ${Math.floor(seconds % 60)}s` : `${Math.ceil(seconds)}s`; }
export function displayPath(value: string) { try { return decodeURIComponent(value); } catch { return value; } }
