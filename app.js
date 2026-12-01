/**
 * Controller: wires the DOM to the services. Keeps no business rules of its own;
 * validation, permissions and persistence all live in the modules it imports.
 */
import { WARDS, SLA_HOURS, PAGE_SIZE, APP_VERSION } from "./config.js";
import { AppError, ValidationError, esc } from "./utils.js";
import { createStore } from "./store.js";
import { createAuth } from "./auth.js";
import { createTicketService } from "./tickets.js";
import { findSimilar } from "./similarity.js";
import { overviewStats, leaderboard, hotspots, paginate } from "./stats.js";
import { priorityScore } from "./sla.js";
import { readImage } from "./images.js";
import * as view from "./render.js";

const $ = (id) => document.getElementById(id);
const clock = () => Date.now();
const wardName = (id) => WARDS.find((w) => w.id === id)?.name ?? "Unknown ward";
const renderCtx = () => ({ now: clock(), wardName });

/* ---------- storage selection (falls back to memory if the browser blocks storage) ---------- */
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
}
function pickStorage(name) {
  try {
    const s = window[name];
    s.setItem("__fw_test", "1");
    s.removeItem("__fw_test");
    return { storage: s, memory: false };
  } catch {
    return { storage: memoryStorage(), memory: true };
  }
}

const local = pickStorage("localStorage");
const session = pickStorage("sessionStorage");
const store = createStore({ storage: local.storage, now: clock });
const auth = createAuth({ storage: session.storage, now: clock });
const svc = createTicketService({ store, auth, now: clock });
const state = { boardPage: 1, engineerPage: 1, auditPage: 1, selected: null, beforePhoto: "" };
let lockTimer = null;

/* ---------- small UI helpers ---------- */
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}

/** Apply data-w percentages through the CSS object model (allowed under a strict CSP). */
function applyWidths(root = document) {
  root.querySelectorAll("[data-w]").forEach((el) => { el.style.width = `${Math.min(100, Math.max(0, Number(el.dataset.w) || 0))}%`; });
}

function reportError(err) {
  if (err instanceof AppError) {
    toast(err.message);
    if (err.code === "AUTH_REQUIRED") { renderSession(); renderEngineer(); }
  } else {
    console.error(err);
    toast("Something went wrong. Please try again.");
  }
}
/** Wrap an event handler so failures become friendly messages instead of silent breakage. */
const guarded = (fn) => async (...args) => { try { await fn(...args); } catch (err) { reportError(err); } };
const isActive = (name) => $(`${name}View`).classList.contains("active");

/* ---------- renderers ---------- */
function renderSession() {
  const s = auth.session();
  $("profileAvatar").textContent = s ? s.user[0].toUpperCase() : "R";
  $("profileName").textContent = s ? s.user : "Resident demo";
  $("profileRole").textContent = s ? s.label : "Community member";
  $("sidebarLogout").classList.toggle("hidden", !s);
}

function renderOverview() {
  const now = clock();
  const tickets = store.db.tickets;
  const st = overviewStats(tickets, now);
  const d = new Date(now);
  const hour = d.getHours();
  $("greetingText").textContent = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  $("todayLabel").textContent = `${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · BENGALURU DEMO`.toUpperCase();
  $("openCount").textContent = st.open;
  $("resolvedCount").textContent = st.resolvedRecent;
  $("slaRate").textContent = st.slaRate === null ? "—" : `${st.slaRate}%`;
  $("attentionCount").textContent = st.attention;
  $("supportTotal").textContent = st.supports;
  $("pulseBars").innerHTML = view.categoryBars(st.categories);
  $("recentList").innerHTML = [...tickets].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5).map((t) => view.recentItem(t, renderCtx())).join("");
  $("hotspotList").innerHTML = view.hotspotList(hotspots(tickets, now), wardName);
  $("miniLeaderboard").innerHTML = leaderboard(tickets).map(view.miniWard).join("");
  $("storageInfo").textContent = store.persistent && !local.memory ? `Local data: ${store.usageKb()} KB · v${APP_VERSION}` : "Storage unavailable · changes are not saved";
  applyWidths();
}

function renderBoard() {
  const status = $("statusFilter").value, cat = $("categoryFilter").value, ward = $("wardFilter").value;
  const q = $("searchFilter").value.trim().toLowerCase().slice(0, 60);
  const list = store.db.tickets
    .filter((t) => (!status || t.status === status) && (!cat || t.category === cat) && (!ward || t.ward === ward)
      && (!q || [t.id, t.location, t.description, t.category, wardName(t.ward)].join(" ").toLowerCase().includes(q)))
    .sort((a, b) => b.createdAt - a.createdAt);
  const page = paginate(list, state.boardPage, PAGE_SIZE.board);
  state.boardPage = page.page;
  $("boardResultCount").textContent = `${page.total} complaint${page.total === 1 ? "" : "s"}`;
  $("ticketGrid").innerHTML = page.items.length ? page.items.map((t) => view.ticketCard(t, renderCtx())).join("") : view.emptyBoard;
  $("boardPager").innerHTML = view.pager("board", page);
}

function renderLeaderboard() {
  $("fullLeaderboard").innerHTML = leaderboard(store.db.tickets).map(view.leaderRow).join("");
  applyWidths($("fullLeaderboard"));
}

function renderEngineerList() {
  const f = $("engineerStatusFilter").value;
  const now = clock();
  const list = store.db.tickets
    .filter((t) => !f || t.status === f)
    .sort((a, b) => priorityScore(b, now) - priorityScore(a, now) || a.deadline - b.deadline);
  const page = paginate(list, state.engineerPage, PAGE_SIZE.engineer);
  state.engineerPage = page.page;
  $("engineerList").innerHTML = page.items.map((t) => view.engineerRow(t, now)).join("");
  $("engineerPager").innerHTML = view.pager("engineer", page);
}

function renderEngineerDetail() {
  const s = auth.session();
  const t = store.db.tickets.find((x) => x.id === state.selected);
  const el = $("engineerDetail");
  if (!s || !t) {
    el.innerHTML = `<div class="empty-state"><span>⚒</span><h3>Select a ticket</h3><p class="muted">Ticket details and update controls will appear here.</p></div>`;
    return;
  }
  el.innerHTML = view.engineerDetail(t, { now: clock(), wardName, role: s.role });
}

function renderAudit() {
  const allowed = auth.can("audit:view");
  $("auditPanel").classList.toggle("hidden", !allowed);
  if (!allowed) return;
  const page = paginate(svc.auditTrail(), state.auditPage, PAGE_SIZE.audit);
  state.auditPage = page.page;
  $("auditList").innerHTML = page.items.length ? page.items.map(view.auditRow).join("") : `<p class="muted small-note">No events yet.</p>`;
  $("auditPager").innerHTML = view.pager("audit", page);
}

/** Show either the sign-in card or the workspace, depending on the current session. */
function renderEngineer() {
  const s = auth.session();
  $("engineerLogin").classList.toggle("hidden", Boolean(s));
  $("engineerWorkspace").classList.toggle("hidden", !s);
  if (!s) { state.selected = null; return; }
  $("sessionInfo").textContent = `ⓘ Signed in as ${s.user} (${s.label}). Updates are saved only in this browser; no municipal authority is notified.`;
  $("exportBtn").classList.toggle("hidden", !auth.can("data:export"));
  renderEngineerList();
  renderEngineerDetail();
  renderAudit();
}

function renderAll() {
  renderSession();
  renderOverview();
  if (isActive("board")) renderBoard();
  if (isActive("leaderboard")) renderLeaderboard();
  if (isActive("engineer")) renderEngineer();
}

const TITLES = { overview: "Overview", board: "Complaint board", report: "Report an issue", leaderboard: "Ward leaderboard", engineer: "Engineer desk" };
function go(name) {
  if (!TITLES[name]) return;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $(`${name}View`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((b) => {
    const on = b.dataset.view === name;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $("pageName").textContent = TITLES[name];
  $("sidebar").classList.remove("open");
  $("menuToggle").setAttribute("aria-expanded", "false");
  if (name === "board") renderBoard();
  if (name === "engineer") renderEngineer();
  if (name === "leaderboard") renderLeaderboard();
  window.scrollTo(0, 0);
}

/* ---------- report form ---------- */
const FIELD_IDS = { category: "newCategory", ward: "newWard", location: "newLocation", description: "newDescription" };
const draftFields = () => ({ category: $("newCategory").value, ward: $("newWard").value, location: $("newLocation").value, description: $("newDescription").value });

function clearFormErrors() {
  $("formErrors").innerHTML = "";
  $("formMessage").textContent = "";
  Object.values(FIELD_IDS).forEach((id) => $(id).removeAttribute("aria-invalid"));
}

function showFieldErrors(errors) {
  $("formErrors").innerHTML = Object.values(errors).map((m) => `<li>${esc(m)}</li>`).join("");
  let first = null;
  for (const field of Object.keys(errors)) {
    const el = $(FIELD_IDS[field]);
    if (el) { el.setAttribute("aria-invalid", "true"); first ??= el; }
  }
  first?.focus();
}

function showSimilar() {
  const matches = findSimilar(store.db.tickets, draftFields());
  const box = $("similarReports");
  box.innerHTML = view.similarBox(matches);
  box.classList.toggle("hidden", matches.length === 0);
}

async function submitReport(e) {
  e.preventDefault();
  clearFormErrors();
  const btn = $("submitBtn");
  btn.disabled = true;
  try {
    const { ticket, compacted } = svc.submitComplaint({ fields: draftFields(), photo: state.beforePhoto, honeypot: $("website").value });
    e.target.reset();
    state.beforePhoto = "";
    $("beforePreview").classList.add("hidden");
    $("similarReports").classList.add("hidden");
    $("descCount").textContent = "0 / 500";
    $("slaHint").textContent = "Pick a category to see its SLA target";
    $("formMessage").textContent = ticket ? `Complaint submitted successfully. Your ticket ID is ${ticket.id}.` : "Complaint received.";
    toast(ticket ? `Complaint submitted · ${ticket.id}` : "Complaint received.");
    if (compacted) toast(`Storage was nearly full, so ${compacted} older photo(s) were removed to make room.`);
    renderAll();
  } catch (err) {
    if (err instanceof ValidationError) showFieldErrors(err.errors); else throw err;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- sign-in ---------- */
function showLockout(ms) {
  clearInterval(lockTimer);
  const end = clock() + ms;
  const tick = () => {
    const left = Math.ceil((end - clock()) / 1000);
    if (left <= 0) { clearInterval(lockTimer); $("loginMessage").textContent = ""; $("loginBtn").disabled = false; return; }
    $("loginMessage").textContent = `Too many failed attempts. Try again in ${left}s.`;
    $("loginBtn").disabled = true;
  };
  tick();
  lockTimer = setInterval(tick, 1000);
}

async function submitLogin(e) {
  e.preventDefault();
  const username = $("loginUser").value.trim();
  const btn = $("loginBtn");
  let locked = false;
  btn.disabled = true;
  $("loginMessage").textContent = "";
  try {
    const res = await auth.login(username, $("loginPass").value);
    if (res.ok) {
      svc.record(res.session.user, "auth:login", res.session.label);
      $("loginForm").reset();
      renderSession();
      renderEngineer();
      toast(`Signed in as ${res.session.label}.`);
      return;
    }
    if (!res.errors) svc.record("anonymous", res.locked ? "auth:lockout" : "auth:failed", username.slice(0, 32));
    $("loginPass").value = "";
    if (res.locked) { locked = true; showLockout(res.retryAfterMs); }
    else $("loginMessage").textContent = res.errors ? Object.values(res.errors).join(" ") : res.error;
  } finally {
    if (!locked) btn.disabled = false;
  }
}

function signOut(reason = "Signed out.") {
  const s = auth.session();
  if (s) svc.record(s.user, "auth:logout", "");
  auth.logout();
  renderSession();
  renderEngineer();
  toast(reason);
}

/* ---------- engineer actions ---------- */
async function saveEngineer() {
  const btn = $("saveEngineer");
  btn.disabled = true;
  try {
    const proof = await readImage($("afterPhotoInput").files[0]);
    svc.updateStatus(state.selected, $("engineerStatus").value, proof);
    renderAll();
    toast("Ticket update saved in this browser.");
  } finally {
    $("saveEngineer")?.removeAttribute("disabled");
  }
}

function downloadCsv() {
  const csv = svc.exportCsv();
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `wardwatch-tickets-${new Date(clock()).toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  renderAudit();
}

/* ---------- event wiring ---------- */
function bindEvents() {
  document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  $("menuToggle").addEventListener("click", () => {
    const open = $("sidebar").classList.toggle("open");
    $("menuToggle").setAttribute("aria-expanded", String(open));
  });
  $("resetDemo").addEventListener("click", guarded(() => {
    if (!confirm("Reset all complaints and votes to the original demo data?")) return;
    svc.resetDemo();
    state.selected = null;
    state.boardPage = state.engineerPage = state.auditPage = 1;
    renderAll();
    toast("Demo data reset.");
  }));

  // Board filters (search is debounced so typing stays smooth)
  let debounce;
  ["statusFilter", "categoryFilter", "wardFilter"].forEach((id) => $(id).addEventListener("change", () => { state.boardPage = 1; renderBoard(); }));
  $("searchFilter").addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => { state.boardPage = 1; renderBoard(); }, 200); });
  $("engineerStatusFilter").addEventListener("change", () => { state.engineerPage = 1; renderEngineerList(); });

  // Delegated clicks keep the handlers stable across re-renders
  $("ticketGrid").addEventListener("click", guarded((e) => {
    const vote = e.target.closest("[data-vote]");
    if (vote) { svc.toggleSupport(vote.dataset.vote); renderBoard(); renderOverview(); return; }
    const fb = e.target.closest("[data-satisfaction]");
    if (fb) { svc.setFeedback(fb.dataset.satisfaction, fb.dataset.value); renderBoard(); toast("Thanks for sharing your feedback."); }
  }));
  document.addEventListener("click", guarded((e) => {
    const p = e.target.closest("[data-page-target]");
    if (!p || p.disabled) return;
    const n = Number(p.dataset.page);
    const target = p.dataset.pageTarget;
    if (target === "board") { state.boardPage = n; renderBoard(); }
    if (target === "engineer") { state.engineerPage = n; renderEngineerList(); }
    if (target === "audit") { state.auditPage = n; renderAudit(); }
  }));
  $("engineerList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-engineer]");
    if (b) { state.selected = b.dataset.engineer; renderEngineerDetail(); }
  });
  $("engineerDetail").addEventListener("click", guarded((e) => { if (e.target.closest("#saveEngineer")) return saveEngineer(); }));
  $("similarReports").addEventListener("click", guarded((e) => {
    const b = e.target.closest("[data-support-similar]");
    if (!b) return;
    const t = store.db.tickets.find((x) => x.id === b.dataset.supportSimilar);
    if (t && !t.voted) svc.toggleSupport(t.id);
    showSimilar();
    renderOverview();
    toast("Thanks, your support was added to the existing report.");
  }));

  // Report form
  ["newCategory", "newWard", "newLocation", "newDescription"].forEach((id) => $(id).addEventListener("input", showSimilar));
  $("newCategory").addEventListener("change", () => {
    const c = $("newCategory").value;
    $("slaHint").textContent = SLA_HOURS[c] ? `${c} SLA target: ${SLA_HOURS[c]} hours` : "Pick a category to see its SLA target";
  });
  $("newDescription").addEventListener("input", () => { $("descCount").textContent = `${$("newDescription").value.length} / 500`; });
  $("beforePhoto").addEventListener("change", guarded(async (e) => {
    const img = $("beforePreview");
    try {
      state.beforePhoto = await readImage(e.target.files[0]);
      if (state.beforePhoto) img.src = state.beforePhoto;
      img.classList.toggle("hidden", !state.beforePhoto);
    } catch (err) {
      state.beforePhoto = "";
      e.target.value = "";
      img.classList.add("hidden");
      throw err;
    }
  }));
  $("reportForm").addEventListener("submit", guarded(submitReport));

  // Sign-in / out and export
  $("loginForm").addEventListener("submit", guarded(submitLogin));
  $("logoutBtn").addEventListener("click", () => signOut());
  $("sidebarLogout").addEventListener("click", () => signOut());
  $("exportBtn").addEventListener("click", guarded(downloadCsv));

  window.addEventListener("error", () => toast("Something went wrong. Please reload the page."));
  window.addEventListener("unhandledrejection", (e) => { e.preventDefault(); reportError(e.reason); });
}

/* ---------- start-up ---------- */
function init() {
  const info = store.load();
  const options = WARDS.map((w) => `<option value="${esc(w.id)}">${esc(w.name)} · Ward ${esc(w.id)}</option>`).join("");
  $("newWard").insertAdjacentHTML("beforeend", options);
  $("wardFilter").insertAdjacentHTML("beforeend", options);
  bindEvents();
  renderAll();

  if (local.memory || !info.persistent) {
    const banner = $("storageBanner");
    banner.textContent = "Browser storage is blocked, so changes will be lost when you close or reload this tab.";
    banner.classList.remove("hidden");
  }
  if (info.recovered) toast("Some saved data was damaged and has been repaired.");

  // Refresh countdowns every minute and enforce session expiry. The open detail pane is left untouched.
  setInterval(() => {
    renderOverview();
    if (isActive("board")) renderBoard();
    if (isActive("engineer")) {
      if (!auth.session() && !$("engineerWorkspace").classList.contains("hidden")) { renderSession(); renderEngineer(); toast("Session expired. Please sign in again."); }
      else if (auth.session()) renderEngineerList();
    }
  }, 60000);
}

init();
