/**
 * Lightweight in-process LRU-style TTL cache.
 * Eliminates repeated SQL round-trips for hot, rarely-changing data.
 * All entries expire automatically; no external dependency needed.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class TTLCache {
  private store = new Map<string, CacheEntry<unknown>>();

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    Array.from(this.store.keys()).forEach(key => {
      if (key.startsWith(prefix)) this.store.delete(key);
    });
  }

  size(): number {
    return this.store.size;
  }
}

// Singleton cache shared across all server modules
export const cache = new TTLCache();

// TTL constants
export const TTL = {
  STATS: 30_000,         // 30 s — dashboard stats
  LIST: 15_000,          // 15 s — document/validation lists
  PKI_STATS: 60_000,     // 60 s — PKI stats (slow aggregate)
  EMPLOYEE_LIST: 30_000, // 30 s — paginated employee list
  CA_INFO: 300_000,      // 5 min — CA provider info
  USER: 60_000,          // 60 s — user profile
};
