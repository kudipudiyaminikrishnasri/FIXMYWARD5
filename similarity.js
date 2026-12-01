/** Duplicate-report detection: ranks open tickets that look like a draft complaint. */
import { tokenize } from "./utils.js";

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * @param {Array} tickets all tickets
 * @param {{category:string, ward:string, location?:string, description?:string}} draft
 * @returns {Array<{ticket:Object, score:number}>} best matches first (max `limit`)
 */
export function findSimilar(tickets, draft, { limit = 3, threshold = 0.2 } = {}) {
  if (!draft.category || !draft.ward) return [];
  const candidates = tickets.filter((t) => t.status !== "Resolved" && t.category === draft.category && t.ward === draft.ward);
  const locTokens = tokenize(draft.location);
  const descTokens = tokenize(draft.description);

  if (!locTokens.size && !descTokens.size) {
    return candidates.sort((a, b) => b.votes - a.votes).slice(0, limit).map((ticket) => ({ ticket, score: 0 }));
  }
  return candidates
    .map((ticket) => {
      const locScore = jaccard(locTokens, tokenize(ticket.location));
      const descScore = jaccard(descTokens, tokenize(ticket.description));
      return { ticket, score: Math.round((0.6 * locScore + 0.4 * descScore) * 100) / 100 };
    })
    .filter((m) => m.score >= threshold)
    .sort((a, b) => b.score - a.score || b.ticket.votes - a.ticket.votes)
    .slice(0, limit);
}
