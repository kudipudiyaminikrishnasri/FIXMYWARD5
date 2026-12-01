/**
 * View templates. Pure functions that turn data into HTML strings; every dynamic
 * value goes through esc(). Widths use data-w (applied via the CSS object model)
 * so the page can run under a strict Content-Security-Policy with no inline styles.
 */
import { CATEGORY_ICONS, SLA_HOURS, STATUS_TRANSITIONS, ROLES } from "./config.js";
import { esc, isSafePhoto } from "./utils.js";
import { slaState, escalation, priorityScore, priorityLabel } from "./sla.js";

export const statusClass = (s) => String(s).toLowerCase().replace(/\s+/g, "-");
const safeImg = (src, alt, cls = "") => (isSafePhoto(src) ? `<img ${cls ? `class="${cls}" ` : ""}src="${src}" alt="${esc(alt)}" loading="lazy">` : "");
const date = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function priorityBadge(t, now) {
  const score = priorityScore(t, now);
  if (t.status === "Resolved") return "";
  const label = priorityLabel(score);
  return `<span class="badge pri-${label.toLowerCase()}" title="Priority score ${score}/100">${label} priority · ${score}</span>`;
}

export function escalationChip(t, now) {
  const e = escalation(t, now);
  return e ? `<span class="badge esc-chip" title="Demo escalation, nothing is sent">⚑ L${e.level} · ${esc(e.label)}</span>` : "";
}

export function recentItem(t, { now, wardName }) {
  return `<div class="recent-item"><div class="category-icon" aria-hidden="true">${CATEGORY_ICONS[t.category]}</div><div class="recent-main"><strong>${esc(t.category)} · ${esc(t.location)}</strong><small>${esc(wardName(t.ward))} · ${esc(t.id)}</small></div><div class="recent-side"><span class="status ${statusClass(t.status)}">${esc(t.status)}</span><small>${esc(slaState(t, now).text)}</small></div></div>`;
}

export function ticketCard(t, { now, wardName }) {
  const sla = slaState(t, now);
  const proof = t.status === "Resolved" && (t.beforePhoto || t.afterPhoto)
    ? `<div class="proof-images">${t.beforePhoto ? `<div><small>Before</small>${safeImg(t.beforePhoto, "Before evidence")}</div>` : ""}${t.afterPhoto ? `<div><small>After · Resolution proof</small>${safeImg(t.afterPhoto, "After evidence")}</div>` : ""}</div>` : "";
  const feedback = t.status === "Resolved"
    ? `<div class="satisfaction"><button class="text-btn" data-satisfaction="${esc(t.id)}" data-value="confirmed">✓ Confirm fix</button><button class="text-btn" data-satisfaction="${esc(t.id)}" data-value="disputed">Dispute fix</button>${t.satisfaction ? `<small>Resident feedback: ${esc(t.satisfaction)}</small>` : ""}</div>` : "";
  return `<article class="ticket-card"><div class="ticket-head"><span class="ticket-id">${esc(t.id)}</span><span class="status ${statusClass(t.status)}">${esc(t.status)}</span></div><h3>${CATEGORY_ICONS[t.category]} ${esc(t.category)} · ${esc(t.location)}</h3><p>${esc(t.description)}</p><div class="ticket-meta"><span>⌖ ${esc(wardName(t.ward))} · Ward ${esc(t.ward)}</span><span>◷ ${SLA_HOURS[t.category]}h target</span>${priorityBadge(t, now)}${escalationChip(t, now)}</div><div class="sla-line"><span>SLA status</span><strong class="${sla.cls}">${esc(sla.text)}</strong></div>${proof}<div class="ticket-actions"><span class="ticket-id">${t.votes} community supports</span><button class="vote-btn ${t.voted ? "voted" : ""}" data-vote="${esc(t.id)}" aria-pressed="${t.voted}">${t.voted ? "✓ Supported" : "♡ Support issue"}</button></div>${feedback}</article>`;
}

export const emptyBoard = `<div class="panel empty-state grid-all"><span>⌕</span><h3>No matching complaints</h3><p>Try changing your filters or report a new issue.</p></div>`;

export function pager(target, { page, pages, total }) {
  if (pages <= 1) return total ? `<span class="pager-info">${total} result${total === 1 ? "" : "s"}</span>` : "";
  return `<nav class="pager" aria-label="Pagination"><button class="secondary-btn" data-page-target="${target}" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>← Previous</button><span class="pager-info">Page ${page} of ${pages}</span><button class="secondary-btn" data-page-target="${target}" data-page="${page + 1}" ${page >= pages ? "disabled" : ""}>Next →</button></nav>`;
}

export function categoryBars(categories) {
  return categories.map((c) => `<div><span>${esc(c.category)} <em>${c.count} open</em></span><b class="bar"><i data-w="${c.pct}"></i></b></div>`).join("");
}

export function hotspotList(spots, wardName) {
  if (!spots.length) return `<p class="muted small-note">No clusters right now. Hotspots appear when several open reports of one type build up in a ward.</p>`;
  return spots.map((s) => `<div class="hotspot"><span class="hot-dot" aria-hidden="true">●</span><div><strong>${esc(wardName(s.ward))} · ${esc(s.category)}</strong><small>${s.count} open reports in the last 14 days</small></div></div>`).join("");
}

export function miniWard(w, i) {
  return `<div class="mini-ward"><span class="rank">#0${i + 1}</span><strong>${esc(w.id)}</strong><small>${esc(w.name)}</small><b>${w.hasData ? `${w.onTime}% on-time` : "No data yet"}</b></div>`;
}

export function leaderRow(w, i) {
  return `<div class="leader-row"><span class="rank-number">${i + 1}</span><div class="leader-name"><strong>${esc(w.name)}</strong><small>Ward ${esc(w.id)} · ${w.open} open · ${w.resolved} resolved</small></div><div class="progress-track"><span data-w="${w.score}"></span></div><strong class="leader-score">${w.score}</strong></div>`;
}

export function similarBox(matches) {
  if (!matches.length) return "";
  return `<strong>Possible duplicates: support one instead of filing again</strong>${matches.map(({ ticket: t, score }) => `<div class="similar-row"><span>${esc(t.id)} · ${esc(t.location)} · ${esc(t.status)}${score ? ` <em>${Math.round(score * 100)}% match</em>` : ""}</span><button type="button" class="text-btn" data-support-similar="${esc(t.id)}" ${t.voted ? "disabled" : ""}>${t.voted ? "✓ Supported" : "Support this"}</button></div>`).join("")}`;
}

export function engineerRow(t, now) {
  const sla = slaState(t, now);
  return `<div class="engineer-list-item"><div><strong>${esc(t.id)} · ${esc(t.category)}</strong><small>${esc(t.location)} · ${esc(t.status)} · <span class="${sla.cls}">${esc(sla.text)}</span>${t.satisfaction === "disputed" ? ` · <span class="sla-breached">Disputed by resident</span>` : ""}</small><div class="row-badges">${priorityBadge(t, now)}${escalationChip(t, now)}</div></div><button data-engineer="${esc(t.id)}">Review →</button></div>`;
}

export function engineerDetail(t, { now, wardName, role }) {
  const sla = slaState(t, now);
  const canReopen = ROLES[role]?.permissions.includes("ticket:reopen");
  const options = [t.status, ...STATUS_TRANSITIONS[t.status].filter((s) => canReopen || t.status !== "Resolved")];
  const timeline = t.history.map((h) => `<li><b>${esc(h.status)}</b> <small>${esc(date(h.at))} · ${esc(h.by)}</small></li>`).join("");
  const locked = t.status === "Resolved" && !canReopen;
  return `<span class="ticket-id">${esc(t.id)}</span><h3>${esc(t.category)} · ${esc(wardName(t.ward))}</h3><p>${esc(t.location)}</p><p>${esc(t.description)}</p><div class="sla-line"><span>Deadline</span><strong class="${sla.cls}">${esc(new Date(t.deadline).toLocaleString("en-IN"))}</strong></div><div class="row-badges">${priorityBadge(t, now)}${escalationChip(t, now)}</div><label>Update status<select id="engineerStatus" ${locked ? "disabled" : ""}>${options.map((s) => `<option ${s === t.status ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label><label>After photo ${t.status === "Resolved" ? "(proof on file)" : "(required to resolve)"}<input id="afterPhotoInput" type="file" accept="image/jpeg,image/png,image/webp"></label>${safeImg(t.afterPhoto, "Current resolution proof", "detail-proof")}<button class="primary-btn" id="saveEngineer">Save ticket update</button><p class="small-note">A ticket cannot be marked Resolved without an after-photo proof.${locked ? " Only a supervisor can reopen resolved tickets." : ""}</p><h4 class="timeline-title">Status history</h4><ol class="timeline">${timeline}</ol>`;
}

export function auditRow(a) {
  return `<div class="audit-row"><small>${esc(date(a.at))}</small><strong>${esc(a.action)}</strong><span>${esc(a.actor)}${a.detail ? ` · ${esc(a.detail)}` : ""}</span></div>`;
}

