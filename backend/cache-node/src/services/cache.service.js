import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

function normalizePolicy(policy) {
  return String(policy ?? "LRU").toUpperCase() === "LFU" ? "LFU" : "LRU";
}

export class CacheService {
  #store = new Map();
  #capacity;
  #defaultTtlSeconds;
  #evictionPolicy;
  #clock;
  #onEviction;
  #onExpiration;
  #persistencePath;

  constructor({
    capacity = 10000,
    defaultTtlSeconds = 300,
    evictionPolicy = "LRU",
    clock = () => Date.now(),
    onEviction = () => {},
    onExpiration = () => {},
    persistencePath = null,
  } = {}) {
    this.#capacity = Math.max(1, Number(capacity) || 1);
    this.#defaultTtlSeconds = Number(defaultTtlSeconds) || 0;
    this.#evictionPolicy = normalizePolicy(evictionPolicy);
    this.#clock = clock;
    this.#onEviction = onEviction;
    this.#onExpiration = onExpiration;
    this.#persistencePath = persistencePath || null;
    this.#restore();
  }

  get capacity() {
    return this.#capacity;
  }

  get defaultTtlSeconds() {
    return this.#defaultTtlSeconds;
  }

  get evictionPolicy() {
    return this.#evictionPolicy;
  }

  put(key, value, ttlSeconds = null) {
    const now = this.#clock();
    let existing = this.#store.get(key);

    if (
      existing?.expiresAt !== null &&
      existing?.expiresAt !== undefined &&
      existing.expiresAt <= now
    ) {
      this.#store.delete(key);
      this.#onExpiration();
      existing = null;
    }

    if (!existing && this.#store.size >= this.#capacity) {
      this.#purgeExpired(now);
      if (this.#store.size >= this.#capacity) {
        this.#evictOne();
      }
    }

    const effectiveTtl =
      ttlSeconds === null || ttlSeconds === undefined
        ? this.#defaultTtlSeconds
        : Number(ttlSeconds);
    const expiresAt =
      effectiveTtl > 0 ? now + effectiveTtl * 1000 : null;

    const entry = {
      key,
      value,
      createdAt: existing?.createdAt ?? now,
      lastAccessedAt: now,
      expiresAt,
      frequency: (existing?.frequency ?? 0) + 1,
    };

    if (this.#evictionPolicy === "LRU") {
      this.#store.delete(key);
      this.#store.set(key, entry);
    } else {
      this.#store.set(key, entry);
    }

    this.#persist();
    return this.#toPublicEntry(entry);
  }

  get(key) {
    const entry = this.#store.get(key);
    if (!entry) {
      return null;
    }

    const now = this.#clock();
    if (entry.expiresAt !== null && entry.expiresAt <= now) {
      this.#store.delete(key);
      this.#onExpiration();
      this.#persist();
      return null;
    }

    entry.lastAccessedAt = now;
    entry.frequency += 1;

    if (this.#evictionPolicy === "LRU") {
      this.#store.delete(key);
      this.#store.set(key, entry);
    }

    return this.#toPublicEntry(entry);
  }

  delete(key) {
    const entry = this.#store.get(key);
    if (!entry) {
      return false;
    }

    if (entry.expiresAt !== null && entry.expiresAt <= this.#clock()) {
      this.#store.delete(key);
      this.#onExpiration();
      this.#persist();
      return false;
    }

    const deleted = this.#store.delete(key);
    if (deleted) this.#persist();
    return deleted;
  }

  exists(key) {
    return this.get(key) !== null;
  }

  size() {
    return this.#store.size;
  }

  clear() {
    this.#store.clear();
    this.#persist();
  }

  cleanupExpired() {
    const now = this.#clock();
    let removed = 0;

    for (const [key, entry] of this.#store) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.#store.delete(key);
        removed += 1;
        this.#onExpiration();
      }
    }

    if (removed > 0) this.#persist();
    return removed;
  }

  #purgeExpired(now) {
    for (const [key, entry] of this.#store) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.#store.delete(key);
        this.#onExpiration();
      }
    }
  }

  #evictOne() {
    let victimKey = null;

    if (this.#evictionPolicy === "LRU") {
      victimKey = this.#store.keys().next().value ?? null;
    } else {
      let victim = null;
      for (const [key, entry] of this.#store) {
        if (
          victim === null ||
          entry.frequency < victim.frequency ||
          (entry.frequency === victim.frequency &&
            entry.lastAccessedAt < victim.lastAccessedAt)
        ) {
          victim = { key, ...entry };
        }
      }
      victimKey = victim?.key ?? null;
    }

    if (victimKey !== null) {
      this.#store.delete(victimKey);
      this.#onEviction();
    }
  }

  #toPublicEntry(entry) {
    return {
      key: entry.key,
      value: entry.value,
      createdAt: new Date(entry.createdAt).toISOString(),
      lastAccessedAt: new Date(entry.lastAccessedAt).toISOString(),
      expiresAt:
        entry.expiresAt === null ? null : new Date(entry.expiresAt).toISOString(),
      frequency: entry.frequency,
    };
  }

  #restore() {
    if (!this.#persistencePath) return;
    let snapshot;
    try {
      snapshot = JSON.parse(readFileSync(this.#persistencePath, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw new Error(`Unable to load cache snapshot: ${error.message}`, { cause: error });
    }
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.entries)) {
      throw new Error(`Unsupported or invalid cache snapshot at ${this.#persistencePath}`);
    }

    const now = this.#clock();
    for (const entry of snapshot.entries) {
      if (
        typeof entry?.key !== "string" || typeof entry.value !== "string" ||
        !Number.isFinite(entry.createdAt) || !Number.isFinite(entry.lastAccessedAt) ||
        (entry.expiresAt !== null && !Number.isFinite(entry.expiresAt)) ||
        !Number.isFinite(entry.frequency)
      ) {
        throw new Error(`Invalid cache entry in snapshot at ${this.#persistencePath}`);
      }
      if (entry.expiresAt !== null && entry.expiresAt <= now) continue;
      this.#store.set(entry.key, entry);
    }

    while (this.#store.size > this.#capacity) this.#evictOne();
    this.#persist();
  }

  #persist() {
    if (!this.#persistencePath) return;
    const directory = dirname(this.#persistencePath);
    const temporaryPath = `${this.#persistencePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        temporaryPath,
        JSON.stringify({ version: 1, entries: [...this.#store.values()] }),
        "utf8",
      );
      renameSync(temporaryPath, this.#persistencePath);
    } catch (error) {
      throw new Error(`Unable to persist cache snapshot: ${error.message}`, { cause: error });
    }
  }
}
