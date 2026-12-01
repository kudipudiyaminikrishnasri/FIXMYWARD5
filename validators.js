/** Pure input validation. No DOM, no storage: trivially unit-testable. */
import { CATEGORIES, WARDS, LIMITS, STATUS_TRANSITIONS, STATUSES } from "./config.js";
import { normalizeText } from "./utils.js";

/**
 * Validate a new complaint.
 * @returns {{valid:boolean, errors:Object<string,string>, value:Object}}
 */
export function validateComplaint(input = {}) {
  const errors = {};
  const category = String(input.category ?? "");
  const ward = String(input.ward ?? "");
  const location = normalizeText(input.location);
  const description = normalizeText(input.description);

  if (!CATEGORIES.includes(category)) errors.category = "Choose a valid issue category.";
  if (!WARDS.some((w) => w.id === ward)) errors.ward = "Choose a valid ward.";

  const L = LIMITS.location;
  if (location.length < L.min || location.length > L.max) errors.location = `Location must be ${L.min}–${L.max} characters.`;
  else if (/[<>]/.test(location)) errors.location = "Location cannot contain < or > characters.";
  else if (!/\p{L}/u.test(location)) errors.location = "Location must include some letters.";

  const D = LIMITS.description;
  if (description.length < D.min || description.length > D.max) errors.description = `Description must be ${D.min}–${D.max} characters.`;
  else if (/[<>]/.test(description)) errors.description = "Description cannot contain < or > characters.";
  else if (description.split(/\s+/).length < 3) errors.description = "Please describe the issue in at least three words.";

  return { valid: Object.keys(errors).length === 0, errors, value: { category, ward, location, description } };
}

/** Check browser-reported file metadata before reading the file. */
export function validateImageMeta(file) {
  if (!file) return { valid: true };
  if (!LIMITS.imageTypes.includes(file.type)) return { valid: false, error: "Only JPG, PNG or WEBP images are allowed." };
  if (!(file.size > 0)) return { valid: false, error: "The selected file is empty." };
  if (file.size > LIMITS.imageBytes) return { valid: false, error: `Image is too large (max ${LIMITS.imageBytes / 1048576} MB).` };
  return { valid: true };
}

/** Identify an image by its magic bytes so a renamed non-image file is rejected. */
export function sniffImageType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** Username/password shape checks (not strength checks: those belong at account creation). */
export function validateCredentials({ username, password } = {}) {
  const errors = {};
  if (!/^[a-z0-9._-]{3,32}$/i.test(String(username ?? ""))) errors.username = "Enter a valid username (3–32 letters, numbers, . _ -).";
  const p = String(password ?? "");
  if (p.length < 8 || p.length > 128) errors.password = "Password must be 8–128 characters.";
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Enforce the status state machine and the mandatory after-photo rule. */
export function validateStatusChange(ticket, next, { hasProof, canReopen }) {
  if (!STATUSES.includes(next)) return { valid: false, error: "Unknown status." };
  if (next === ticket.status) return { valid: false, error: "Ticket already has this status." };
  if (!STATUS_TRANSITIONS[ticket.status]?.includes(next)) return { valid: false, error: `Cannot move a ticket from ${ticket.status} to ${next}.` };
  if (ticket.status === "Resolved" && !canReopen) return { valid: false, error: "Only a supervisor can reopen a resolved ticket." };
  if (next === "Resolved" && !hasProof) return { valid: false, error: "Upload an after photo before resolving this ticket." };
  return { valid: true };
}
