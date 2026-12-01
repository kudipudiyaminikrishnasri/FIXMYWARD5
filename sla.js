/** SLA, escalation and priority calculations. Pure functions: `now` is always injected. */
import { SLA_HOURS, HOUR, ESCALATION_TIERS, CATEGORY_WEIGHT } from "./config.js";
import { clamp } from "./utils.js";

export function formatTimeLeft(ms) {
  if (ms <= 0) return "SLA breached";
  const totalHours = Math.floor(ms / HOUR);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = Math.floor((ms % HOUR) / 60000);
  return days ? `${days}d ${hours}h left` : `${hours}h ${minutes}m left`;
}

/** @returns {{text:string, cls:string, state:"resolved"|"overdue"|"near"|"safe"}} */
export function slaState(ticket, now) {
  if (ticket.status === "Resolved") return { text: "Resolved", cls: "sla-safe", state: "resolved" };
  const left = ticket.deadline - now;
  if (left <= 0) return { text: "Overdue", cls: "sla-breached", state: "overdue" };
  const nearWindow = Math.min(12 * HOUR, SLA_HOURS[ticket.category] * 0.25 * HOUR);
  return { text: formatTimeLeft(left), cls: left < nearWindow ? "sla-near" : "sla-safe", state: left < nearWindow ? "near" : "safe" };
}

/** Highest escalation tier reached by an overdue, unresolved ticket (or null). */
export function escalation(ticket, now) {
  if (ticket.status === "Resolved" || ticket.deadline > now) return null;
  const overdueHours = (now - ticket.deadline) / HOUR;
  return [...ESCALATION_TIERS].reverse().find((t) => overdueHours >= t.afterOverdueHours) ?? null;
}

/** 0-100 score combining category impact, community support and deadline pressure. */
export function priorityScore(ticket, now) {
  if (ticket.status === "Resolved") return 0;
  const category = CATEGORY_WEIGHT[ticket.category] ?? 10;
  const support = Math.min(ticket.votes, 25);
  const slaMs = SLA_HOURS[ticket.category] * HOUR;
  const used = clamp((now - ticket.createdAt) / slaMs, 0, 1);
  const urgency = ticket.deadline <= now ? 40 : Math.round(used * 30);
  return clamp(Math.round(category + support + urgency), 0, 100);
}

export function priorityLabel(score) {
  if (score >= 70) return "Critical";
  if (score >= 50) return "High";
  if (score >= 30) return "Medium";
  return "Low";
}
