export const CACHE_TTL = 30_000;
/** Folder paths and item details change rarely, and every change made here clears the cache, so they are kept longer. */
export const STABLE_TTL = 300_000;
const MAX_ENTRIES = 500;
interface Entry { value: unknown; expires: number; generation: number }
export class CacheStore {
  private entries = new Map<string, Entry>();
  private generation = 0;
  get revision() { return this.generation; }
  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry || entry.expires <= Date.now() || entry.generation !== this.generation) {
      this.entries.delete(key);
      return undefined;
    }
    return structuredClone(entry.value) as T;
  }
  async remember<T>(key: string, read: () => Promise<T>, ttl = CACHE_TTL): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;
    const generation = this.generation;
    const value = await read();
    if (generation === this.generation) {
      if (this.entries.size >= MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value!);
      this.entries.set(key, { value: structuredClone(value), expires: Date.now() + ttl, generation });
    }
    return value;
  }
  // A moved folder changes descendant paths and ancestor totals as well as its own listing.
  invalidatePath(_path: string) { this.generation++; this.entries.clear(); }
  invalidateFolder(_id: string) { this.generation++; this.entries.clear(); }
}
const stores = new Map<string, CacheStore>();
export function cacheFor(key: string) {
  let cache = stores.get(key);
  if (!cache) { if (stores.size >= 8) stores.clear(); cache = new CacheStore(); stores.set(key, cache); }
  return cache;
}
