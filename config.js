/**
 * Central configuration. Every business rule (SLA targets, limits, roles,
 * escalation tiers) lives here so it can be changed without touching logic.
 */
export const APP_VERSION = "2.0.0";
export const SCHEMA_VERSION = 2;

export const STORAGE_KEY = "fixmyward_wardwatch_v2";
export const LEGACY_STORAGE_KEY = "fixmyward_wardwatch_v1";
export const SESSION_KEY = "fixmyward_session";
export const LOCKOUT_KEY = "fixmyward_lockout";

export const HOUR = 3600000;
export const DAY = 24 * HOUR;

export const WARDS = Object.freeze([
  { id: "12", name: "Indiranagar" },
  { id: "08", name: "Koramangala" },
  { id: "21", name: "Whitefield" },
  { id: "04", name: "Jayanagar" },
  { id: "16", name: "Malleshwaram" },
]);

export const CATEGORIES = Object.freeze(["Pothole", "Streetlight", "Garbage", "Drainage"]);
export const SLA_HOURS = Object.freeze({ Pothole: 48, Streetlight: 72, Garbage: 24, Drainage: 36 });
export const CATEGORY_ICONS = Object.freeze({ Pothole: "▱", Streetlight: "☼", Garbage: "♲", Drainage: "≋" });
/** Relative urgency of each category, used by the priority score (0-25). */
export const CATEGORY_WEIGHT = Object.freeze({ Drainage: 25, Pothole: 20, Streetlight: 15, Garbage: 12 });

export const STATUSES = Object.freeze(["Reported", "In Progress", "Resolved"]);
/** Allowed status transitions (a simple state machine). Reopening needs the `ticket:reopen` permission. */
export const STATUS_TRANSITIONS = Object.freeze({
  "Reported": ["In Progress", "Resolved"],
  "In Progress": ["Resolved"],
  "Resolved": ["In Progress"],
});

export const LIMITS = Object.freeze({
  location: { min: 5, max: 100 },
  description: { min: 15, max: 500 },
  imageBytes: 5 * 1024 * 1024,
  imageMaxDimension: 700,
  imageTypes: ["image/jpeg", "image/png", "image/webp"],
  auditEntries: 200,
  historyEntries: 20,
  submissionsPerWindow: 5,
  submissionWindowMs: 10 * 60 * 1000,
  maxPhotoDataUrlLength: 400000,
});

export const PAGE_SIZE = Object.freeze({ board: 6, engineer: 8, audit: 8 });

export const AUTH = Object.freeze({
  maxAttempts: 5,
  lockoutMs: 30 * 1000,
  sessionMs: 15 * 60 * 1000,
  pbkdf2Iterations: 100000,
});

/** Role-based access control (SRS 5.2 / 5.3). Permissions are checked in the service layer, not just the UI. */
export const ROLES = Object.freeze({
  engineer: {
    label: "Ward Engineer",
    permissions: ["desk:view", "ticket:update", "ticket:proof"],
  },
  supervisor: {
    label: "Zonal Supervisor",
    permissions: ["desk:view", "ticket:update", "ticket:proof", "ticket:reopen", "audit:view", "data:export"],
  },
});

/** Overdue tickets climb these tiers. Demo-only: nothing is actually sent. */
export const ESCALATION_TIERS = Object.freeze([
  { afterOverdueHours: 0, level: 1, label: "Zonal Deputy Commissioner" },
  { afterOverdueHours: 48, level: 2, label: "Joint Commissioner" },
]);

export const HOTSPOT = Object.freeze({ minOpen: 2, windowDays: 14 });
