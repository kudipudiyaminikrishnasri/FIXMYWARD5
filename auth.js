/**
 * Authentication and role-based access control for the Engineer Desk.
 *
 * Passwords are never stored or compared in plain text: each demo account holds a
 * random salt and a PBKDF2-SHA256 hash. Failed logins trigger an escalating lockout,
 * sessions expire after inactivity, and every privileged action calls `require()`.
 *
 * IMPORTANT: this is a front-end prototype, so these checks can be bypassed by anyone
 * with developer tools. A production system must repeat them on a server.
 */
import { AUTH, ROLES, SESSION_KEY, LOCKOUT_KEY } from "./config.js";
import { AppError, safeEqual } from "./utils.js";
import { validateCredentials } from "./validators.js";

/** Demo accounts (passwords are listed in the README). Only salted hashes are kept here. */
export const DEMO_ACCOUNTS = Object.freeze({
  engineer1: { role: "engineer", salt: "9f3a6c1e7b2d4a80c5e1f7093b6d2a48", hash: "266ed16497f23c19242e559970734fb2670608b783e36be59c65c15fdb51cc7f" },
  supervisor1: { role: "supervisor", salt: "41d8b07e5c9a3f26e8b1d04a7c35f9e2", hash: "77cb70263b30a7f9ad46e1bb54b2ed6a38ca319d95cbe8ddd9cce451ca4ad6c6" },
});

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));

/** PBKDF2-SHA256 → hex string. */
export async function hashPassword(password, saltHex, iterations = AUTH.pbkdf2Iterations, subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new AppError("Secure login needs HTTPS or localhost (Web Crypto is unavailable).", "NO_CRYPTO");
  const key = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(bits);
}

export function createAuth({ storage, now = () => Date.now(), accounts = DEMO_ACCOUNTS, subtle = globalThis.crypto?.subtle, iterations = AUTH.pbkdf2Iterations }) {
  const read = (key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch { /* session storage unavailable: user stays logged out */ } };
  const drop = (key) => { try { storage.removeItem(key); } catch { /* ignore */ } };

  /** Current session, or null if absent, malformed or expired. */
  function session() {
    const s = read(SESSION_KEY);
    if (!s || typeof s.user !== "string" || !ROLES[s.role] || !(s.expiresAt > now())) {
      if (s) drop(SESSION_KEY);
      return null;
    }
    return { user: s.user, role: s.role, label: ROLES[s.role].label, expiresAt: s.expiresAt };
  }

  /** Sliding expiry: every successful privileged action extends the session. */
  function touch() {
    const s = read(SESSION_KEY);
    if (s) write(SESSION_KEY, { ...s, expiresAt: now() + AUTH.sessionMs });
  }

  function can(permission) {
    const s = session();
    return Boolean(s && ROLES[s.role].permissions.includes(permission));
  }

  /** Throws unless the current session holds `permission`. */
  function require(permission) {
    const s = session();
    if (!s) throw new AppError("Please sign in to use the Engineer Desk.", "AUTH_REQUIRED");
    if (!ROLES[s.role].permissions.includes(permission)) throw new AppError("Your role does not allow this action.", "FORBIDDEN");
    touch();
    return s;
  }

  async function login(username, password) {
    const state = read(LOCKOUT_KEY) ?? { fails: 0, locks: 0, lockedUntil: 0 };
    if (state.lockedUntil > now()) return { ok: false, locked: true, retryAfterMs: state.lockedUntil - now(), error: "Too many failed attempts." };

    const shape = validateCredentials({ username, password });
    if (!shape.valid) return { ok: false, errors: shape.errors, error: "Check your username and password format." };

    const name = String(username).toLowerCase();
    const account = Object.hasOwn(accounts, name) ? accounts[name] : null;
    // Always hash, even for unknown users, so response time does not reveal valid usernames.
    const candidate = await hashPassword(password, account?.salt ?? "00".repeat(16), iterations, subtle);
    if (account && safeEqual(candidate, account.hash)) {
      drop(LOCKOUT_KEY);
      const id = toHex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
      write(SESSION_KEY, { id, user: name, role: account.role, expiresAt: now() + AUTH.sessionMs });
      return { ok: true, session: session() };
    }

    state.fails += 1;
    if (state.fails >= AUTH.maxAttempts) {
      state.lockedUntil = now() + AUTH.lockoutMs * 2 ** state.locks;
      state.locks += 1;
      state.fails = 0;
    }
    write(LOCKOUT_KEY, state);
    const locked = state.lockedUntil > now();
    return {
      ok: false, locked, retryAfterMs: locked ? state.lockedUntil - now() : 0,
      error: locked ? "Too many failed attempts." : `Invalid username or password. ${AUTH.maxAttempts - state.fails} attempt(s) left.`,
    };
  }

  function logout() { drop(SESSION_KEY); }

  return { login, logout, session, can, require, touch };
}
