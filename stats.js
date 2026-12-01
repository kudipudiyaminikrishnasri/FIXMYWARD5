/** Aggregations for dashboards, leaderboard, hotspots, pagination and CSV export. Pure functions. */
import { WARDS, CATEGORIES, DAY, HOUR, HOTSPOT } from "./config.js";
import { csvCell } from "./utils.js";
import { priorityScore } from "./sla.js";

const wasOnTime = (t) => (t.resolvedAt ?? Infinity) <= t.deadline;

export function wardStats(tickets, wards = WARDS) {
  return wards.map((w) => {
    const own = tickets.filter((t) => t.ward === w.id);
    const resolved = own.filter((t) => t.status === "Resolved");
    const open = own.length - resolved.length;
    const onTime = resolved.length ? Math.round((resolved.filter(wasOnTime).length / resolved.length) * 100) : 0;
    return { ...w, total: own.length, open, resolved: resolved.length, onTime, hasData: resolved.length > 0 };
  });
}

/** Score = 70% on-time rate + 30% fewer open tickets (normalised to the busiest ward). */
export function leaderboard(tickets, wards = WARDS) {
  const stats = wardStats(tickets, wards);
  const maxOpen = Math.max(1, ...stats.map((w) => w.open));
  return stats
    .map((w) => ({ ...w, score: Math.round(w.onTime * 0.7 + (1 - w.open / maxOpen) * 30) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function overviewStats(tickets, now) {
  const open = tickets.filter((t) => t.status !== "Resolved");
  const resolved = tickets.filter((t) => t.status === "Resolved");
  const overdue = open.filter((t) => t.deadline <= now);
  const near = open.filter((t) => t.deadline > now && t.deadline - now < 12 * HOUR);
  const timed = resolved.filter((t) => t.resolvedAt);
  const maxOpenByCat = Math.max(1, ...CATEGORIES.map((c) => open.filter((t) => t.category === c).length));
  return {
    open: open.length,
    resolvedRecent: resolved.filter((t) => t.resolvedAt && now - t.resolvedAt <= 30 * DAY).length,
    slaRate: timed.length ? Math.round((timed.filter(wasOnTime).length / timed.length) * 100) : null,
    attention: overdue.length + near.length,
    supports: tickets.reduce((sum, t) => sum + t.votes, 0),
    categories: CATEGORIES.map((category) => {
      const count = open.filter((t) => t.category === category).length;
      return { category, count, pct: Math.round((count / maxOpenByCat) * 100) };
    }),
  };
}

/** Ward + category pairs with several recent open reports: likely a systemic problem. */
export function hotspots(tickets, now, { minOpen, windowDays } = HOTSPOT) {
  const groups = new Map();
  for (const t of tickets) {
    if (t.status === "Resolved" || now - t.createdAt > windowDays * DAY) continue;
    const key = `${t.ward}|${t.category}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups]
    .filter(([, count]) => count >= minOpen)
    .map(([key, count]) => ({ ward: key.split("|")[0], category: key.split("|")[1], count }))
    .sort((a, b) => b.count - a.count);
}

export function paginate(items, page, size) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages, total: items.length };
}

export function ticketsToCsv(tickets, wardName, now) {
  const header = ["Ticket", "Category", "Ward", "Location", "Status", "Priority score", "Votes", "Created", "SLA deadline", "Resolved"];
  const iso = (ms) => (ms ? new Date(ms).toISOString() : "");
  const rows = tickets.map((t) => [
    t.id, t.category, wardName(t.ward), t.location, t.status, priorityScore(t, now), t.votes, iso(t.createdAt), iso(t.deadline), iso(t.resolvedAt),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
