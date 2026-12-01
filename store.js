/**
 * Persistence layer (repository). Knows how to load, validate, migrate and save
 * the database, and how to survive a full or unavailable storage area.
 * The storage object is injected, so tests can use an in-memory fake.
 */
import {
  STORAGE_KEY, LEGACY_STORAGE_KEY, SCHEMA_VERSION, CATEGORIES, WARDS, STATUSES, LIMITS,
} from "./config.js";
import { AppError, normalizeText, isSafePhoto } from "./utils.js";
import { makeSeed } from "./seed.js";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const TICKET_ID = /^FW-\d{2}-\d{4}$/;

/** Validate one stored ticket. Anything tampered with or corrupted is repaired or dropped. */
export function sanitizeTicket(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!TICKET_ID.test(String(raw.id))) return null;
  if (!CATEGORIES.includes(raw.category) || !WARDS.some((w) => w.id === raw.ward) || !STATUSES.includes(raw.status)) return null;
  if (!finite(raw.createdAt) || !finite(raw.deadline)) return null;
  const location = normalizeText(raw.location).slice(0, LIMITS.location.max);
  const description = normalizeText(raw.description).slice(0, LIMITS.description.max);
  if (!location || !description) return null;
  const history = (Array.isArray(raw.history) ? raw.history : [])
    .filter((h) => h && finite(h.at) && STATUSES.includes(h.status))
    .map((h) => ({ at: h.at, status: h.status, by: normalizeText(h.by).slice(0, 40) || "System" }))
    .slice(-LIMITS.historyEntries);
  return {
    id: raw.id, category: raw.category, ward: raw.ward, status: raw.status, location, description,
    createdAt: raw.createdAt, deadline: raw.deadline,
    votes: finite(raw.votes) ? Math.min(1e6, Math.max(0, Math.floor(raw.votes))) : 0,
    voted: raw.voted === true,
    beforePhoto: isSafePhoto(raw.beforePhoto) ? raw.beforePhoto : "",
    afterPhoto: isSafePhoto(raw.afterPhoto) ? raw.afterPhoto : "",
    resolvedAt: raw.status === "Resolved" && finite(raw.resolvedAt) ? raw.resolvedAt : null,
    satisfaction: raw.status === "Resolved" && ["confirmed", "disputed"].includes(raw.satisfaction) ? raw.satisfaction : null,
    history,
  };
}

/** @returns {{db:Object, dropped:number}} */
export function sanitizeDb(raw) {
  const incoming = Array.isArray(raw?.tickets) ? raw.tickets : [];
  const seen = new Set();
  const tickets = [];
  for (const item of incoming) {
    const t = sanitizeTicket(item);
    if (t && !seen.has(t.id)) { seen.add(t.id); tickets.push(t); }
  }
  const maxId = tickets.reduce((m, t) => Math.max(m, Number(t.id.slice(-4))), 1000);
  const next = Math.max(finite(raw?.next) ? Math.floor(raw.next) : 0, maxId + 1);
  const submissions = (Array.isArray(raw?.meta?.submissions) ? raw.meta.submissions : []).filter(finite).slice(-50);
  const audit = (Array.isArray(raw?.audit) ? raw.audit : [])
    .filter((a) => a && finite(a.at))
    .map((a) => ({ at: a.at, actor: normalizeText(a.actor).slice(0, 40), action: normalizeText(a.action).slice(0, 40), detail: normalizeText(a.detail).slice(0, 160) }))
    .slice(-LIMITS.auditEntries);
  return { db: { version: SCHEMA_VERSION, tickets, next, meta: { submissions }, audit }, dropped: incoming.length - tickets.length };
}

export function createStore({ storage, now = () => Date.now() }) {
  let db = { version: SCHEMA_VERSION, tickets: [], next: 1001, meta: { submissions: [] }, audit: [] };
  let persistent = true;

  const freshDb = () => ({ version: SCHEMA_VERSION, tickets: makeSeed(now()), next: 1026, meta: { submissions: [] }, audit: [] });

  /** Try to write the database. If storage is full, drop the oldest "before" photos and retry. */
  function persist() {
    if (!persistent) return { ok: true, compacted: 0 };
    const write = () => { try { storage.setItem(STORAGE_KEY, JSON.stringify(db)); return true; } catch { return false; } };
    if (write()) return { ok: true, compacted: 0 };
    let compacted = 0;
    const candidates = db.tickets.filter((t) => t.beforePhoto).sort((a, b) => a.createdAt - b.createdAt);
    for (const t of candidates) {
      t.beforePhoto = "";
      compacted++;
      if (write()) return { ok: true, compacted };
    }
    return { ok: false, compacted };
  }

  return {
    get db() { return db; },
    get persistent() { return persistent; },

    /** Load from storage, migrating v1 data and repairing corruption. */
    load() {
      let raw = null;
      let recovered = false;
      try {
        storage.setItem("__fw_probe", "1");
        storage.removeItem("__fw_probe");
      } catch { persistent = false; }
      if (persistent) {
        for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
          try {
            const text = storage.getItem(key);
            if (text) { raw = JSON.parse(text); break; }
          } catch { recovered = true; }
        }
      }
      if (!raw) {
        db = freshDb();
        if (persistent) persist();
        return { recovered, persistent, fresh: true, dropped: 0 };
      }
      const { db: clean, dropped } = sanitizeDb(raw);
      db = clean.tickets.length ? clean : { ...freshDb(), audit: clean.audit };
      if (persistent) persist();
      return { recovered: recovered || dropped > 0, persistent, fresh: false, dropped };
    },

    /**
     * Run `mutator` against the database and save. If saving fails the in-memory
     * state is rolled back and an AppError is thrown, so UI and storage never diverge.
     */
    commit(mutator) {
      const backup = structuredClone(db);
      try {
        const result = mutator(db);
        const saved = persist();
        if (!saved.ok) throw new AppError("Browser storage is full. Remove some photos or reset the demo data and try again.", "STORAGE_FULL");
        return { result, compacted: saved.compacted };
      } catch (err) {
        db = backup;
        throw err;
      }
    },

    /** Replace everything with the sample data. */
    reset() { db = freshDb(); persist(); },

    /** Approximate size of the saved data in KB. */
    usageKb() {
      try { return Math.round((storage.getItem(STORAGE_KEY)?.length ?? 0) / 1024); } catch { return 0; }
    },
  };
}
