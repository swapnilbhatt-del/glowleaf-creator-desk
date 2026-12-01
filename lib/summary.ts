import type { Invitation } from "./types";

/** One line per invitation: INV-001 | CONFIRMED | 12000 */
export function summaryLine(i: Invitation): string {
  const status =
    i.status === "confirmed" ? "CONFIRMED"
    : i.status === "needs_you" ? "ESCALATED"
    : i.status === "no_response" ? "NO_RESPONSE"
    : i.status === "declined" ? "DECLINED"
    : "IN_CONVERSATION";
  return `${i.invite_code} | ${status} | ${i.status === "confirmed" && i.agreed_fee ? i.agreed_fee : "-"}`;
}
