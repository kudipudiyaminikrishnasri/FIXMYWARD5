/**
 * Service layer: every business operation goes through here. It combines validation,
 * authorisation (auth.require), persistence (store.commit) and audit logging, so the UI
 * never touches the database directly.
 */
import { LIMITS, STATUSES, WARDS, SLA_HOURS, HOUR } from "./config.js";
import { AppError, ValidationError, isSafePhoto } from "./utils.js";
import { validateComplaint, validateStatusChange } from "./validators.js";
import { ticketsToCsv } from "./stats.js";

const wardName = (id) => WARDS.find((w) => w.id === id)?.name ?? "Unknown ward";

export function createTicketService({ store, auth, now = () => Date.now() }) {
  const find = (db, id) => db.tickets.find((t) => t.id === id);

  function log(db, actor, action, detail = "") {
    db.audit.push({ at: now(), actor, action, detail });
    if (db.audit.length > LIMITS.auditEntries) db.audit.splice(0, db.audit.length - LIMITS.auditEntries);
  }

  /** Record an event (e.g. login) in the audit trail. Auditing must never break the UI. */
  function record(actor, action, detail) {
    try { store.commit((db) => log(db, actor, action, detail)); } catch { /* ignore */ }
  }

  return {
    record,

    /**
     * Create a complaint. Applies a honeypot check, validation, photo checks and a rate limit.
     * @returns {{ticket:Object|null, compacted:number}} ticket is null when a bot is silently discarded
     */
    submitComplaint({ fields, photo = "", honeypot = "" }) {
      if (honeypot) return { ticket: null, compacted: 0 };
      const { valid, errors, value } = validateComplaint(fields);
      if (!valid) throw new ValidationError(errors);
      if (photo && !isSafePhoto(photo)) throw new AppError("The attached photo is not valid.", "BAD_PHOTO");

      const t0 = now();
      const recent = store.db.meta.submissions.filter((ts) => t0 - ts < LIMITS.submissionWindowMs);
      if (recent.length >= LIMITS.submissionsPerWindow) {
        const wait = Math.ceil((LIMITS.submissionWindowMs - (t0 - recent[0])) / 60000);
        throw new AppError(`You have submitted several complaints recently. Please try again in about ${wait} minute(s).`, "RATE_LIMIT");
      }

      const { result, compacted } = store.commit((db) => {
        const year = String(new Date(t0).getFullYear()).slice(2);
        const id = `FW-${year}-${String(db.next++).padStart(4, "0")}`;
        const ticket = {
          id, ...value, status: "Reported", createdAt: t0, votes: 0, voted: false,
          deadline: t0 + SLA_HOURS[value.category] * HOUR,
          beforePhoto: photo, afterPhoto: "", resolvedAt: null, satisfaction: null,
          history: [{ at: t0, status: "Reported", by: "Resident" }],
        };
        db.tickets.unshift(ticket);
        db.meta.submissions = [...recent, t0];
        log(db, "resident", "ticket:create", id);
        return ticket;
      });
      return { ticket: result, compacted };
    },

    /** Toggle the resident's support for a ticket. */
    toggleSupport(id) {
      return store.commit((db) => {
        const t = find(db, id);
        if (!t) throw new AppError("That complaint no longer exists.", "NOT_FOUND");
        t.voted = !t.voted;
        t.votes = Math.max(0, t.votes + (t.voted ? 1 : -1));
        return t;
      }).result;
    },

    /** Resident confirms or disputes a resolved ticket. */
    setFeedback(id, value) {
      if (!["confirmed", "disputed"].includes(value)) throw new AppError("Invalid feedback value.", "BAD_INPUT");
      return store.commit((db) => {
        const t = find(db, id);
        if (!t) throw new AppError("That complaint no longer exists.", "NOT_FOUND");
        if (t.status !== "Resolved") throw new AppError("Feedback is only possible once a complaint is resolved.", "BAD_STATE");
        t.satisfaction = value;
        log(db, "resident", `feedback:${value}`, id);
        return t;
      }).result;
    },

    /** Engineer/supervisor status change. Requires a valid session with the right permission. */
    updateStatus(id, status, proof = "") {
      const session = auth.require("ticket:update");
      if (proof) { auth.require("ticket:proof"); if (!isSafePhoto(proof)) throw new AppError("The proof photo is not valid.", "BAD_PHOTO"); }
      if (!STATUSES.includes(status)) throw new AppError("Unknown status.", "BAD_INPUT");

      return store.commit((db) => {
        const t = find(db, id);
        if (!t) throw new AppError("That complaint no longer exists.", "NOT_FOUND");
        const by = `${session.label} (${session.user})`;
        if (status === t.status) {
          if (!proof) throw new AppError("Nothing to save: change the status or attach a photo.", "NO_CHANGE");
          t.afterPhoto = proof;
          log(db, session.user, "ticket:proof", id);
          return t;
        }
        const check = validateStatusChange(t, status, { hasProof: Boolean(proof || t.afterPhoto), canReopen: auth.can("ticket:reopen") });
        if (!check.valid) throw new AppError(check.error, "BAD_TRANSITION");
        if (proof) t.afterPhoto = proof;
        t.status = status;
        t.resolvedAt = status === "Resolved" ? now() : null;
        if (status !== "Resolved") t.satisfaction = null;
        t.history = [...t.history, { at: now(), status, by }].slice(-LIMITS.historyEntries);
        log(db, session.user, "ticket:status", `${id} → ${status}`);
        return t;
      }).result;
    },

    /** Supervisor-only CSV export (formula-injection safe). */
    exportCsv() {
      const session = auth.require("data:export");
      record(session.user, "data:export", `${store.db.tickets.length} tickets`);
      return ticketsToCsv(store.db.tickets, wardName, now());
    },

    /** Supervisor-only audit trail, newest first. */
    auditTrail() {
      auth.require("audit:view");
      return [...store.db.audit].reverse();
    },

    resetDemo() {
      store.reset();
      record("resident", "demo:reset", "");
    },
  };
}
