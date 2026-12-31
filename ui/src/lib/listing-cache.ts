import type { Listing } from '../../../shared/types';
// Recently opened folders, kept for a short while so going back (or re-opening) is instant.
// The page still asks the server and replaces this copy, so nothing stays stale for long.
const MAX_AGE = 5 * 60_000, MAX_ENTRIES = 40;
const listings = new Map<string, { listing: Listing; saved: number }>();
const key = (drive: number, path: string, sort: string, dir: string) => [drive, path, sort, dir].join('\0');
export function remember(drive: number, path: string, sort: string, dir: string, listing: Listing) {
  const id = key(drive, path, sort, dir); listings.delete(id);
  listings.set(id, { listing, saved: Date.now() });
  if (listings.size > MAX_ENTRIES) listings.delete(listings.keys().next().value!);
}
export function recall(drive: number, path: string, sort: string, dir: string) {
  const entry = listings.get(key(drive, path, sort, dir));
  return entry && Date.now() - entry.saved < MAX_AGE ? entry.listing : null;
}
export function forgetListings() { listings.clear(); }
