import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Intent, ParsedReply } from "./types";

const TERM_RULES: [RegExp, string][] = [
  [/exclusiv/i, "exclusivity"],
  [/\b(ad|ads|paid|boost(ed|ing)?)\s*(usage|rights|spend)\b|\bwhitelist|\bpaid partnership ads?\b|\bspark ads?\b/i, "ad usage rights"],
  [/\busage rights?\b|\bperpetual\b|\blicen[cs]e\b/i, "content usage rights"],
  [/\b(advance|upfront|up-front)\b.*\b(pay|payment|fee)\b|\b(pay|payment)\b.*\b(advance|upfront)\b/i, "advance payment"],
  [/\b(contract|nda|agreement)\b/i, "a contract or agreement"],
  [/\b(travel|flight|hotel|accommodation)\b/i, "travel or expenses"],
  [/\b(extra|additional|more)\s+(reel|story|stories|post|posts|deliverable)/i, "a change to deliverables"],
  [/\b(deadline|date)\b.*\b(extend|later|push|move)\b|\b(extend|push|move)\b.*\b(deadline|date)\b/i, "a different deadline"],
];

/** Pull a rupee amount from free text: ₹10,500 · Rs 9000 · 25k · 1.2L · 22,000 */
export function extractFee(text: string): number | null {
  const t = text.replace(/₹/g, " ₹ ");
  const candidates: number[] = [];
  const re = /(₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|lac)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const cur = m[1];
    const raw = m[2]!.replace(/,/g, "");
    const unit = (m[3] || "").toLowerCase();
    let v = parseFloat(raw);
    if (Number.isNaN(v)) continue;
    if (unit === "k" || unit === "thousand") v *= 1000;
    else if (unit.startsWith("l")) v *= 100000;
    const hasMarker = !!cur || !!unit;
    if (!hasMarker && v < 1000) continue; // "3 months", "2 stories"
    if (v < 500) continue;
    candidates.push(Math.round(v));
  }
  if (!candidates.length) return null;
  // The last amount named is usually the ask ("instead of 9k I'd need 12k").
  return candidates[candidates.length - 1]!;
}

export function keywordParse(text: string): ParsedReply {
  const t = text.toLowerCase().replace(/[’']/g, "'");
  const terms = TERM_RULES.filter(([re]) => re.test(t)).map(([, label]) => label);
  const fee = extractFee(text);

  let intent: Intent;
  if (/\b(stop (emailing|contacting|messaging)|unsubscribe|don't (email|contact|message) me|do not (email|contact|message)|remove me|take me off)\b/.test(t)) {
    intent = "opt_out";
  } else if (fee !== null) {
    intent = /\b(yes|yep|yeah|sure|ok|okay|works|deal|confirm|happy to|agreed)\b/.test(t) && !/\b(need|charge|rate|could you|can you|instead|at least|minimum|quote)\b/.test(t)
      ? "accept"
      : "counter";
  } else if (/\b(not interested|no thanks|no thank you|i'll pass|will pass|pass on this|decline|can't do|cannot do|won't be able|not able to|not this time|not for me|unable to)\b|^\s*no\b/.test(t)) {
    intent = "decline";
  } else if (/\b(yes|yep|yeah|yup|sure|deal|works for me|sounds good|sounds great|happy to|count me in|i'm in|agreed|okay|ok|let's do it|lets do it|absolutely|definitely|done|confirmed|go ahead)\b/.test(t)) {
    intent = "accept";
  } else if (t.includes("?")) {
    intent = "question";
  } else {
    intent = "unclear";
  }
  return { intent, fee, terms, source: "keywords" };
}

const ReplySchema = z.object({
  intent: z.enum(["accept", "decline", "counter", "opt_out", "question", "unclear"]),
  fee_inr: z.number().int().nullable(),
  terms_outside_brief: z.array(z.string()),
});

const SYSTEM = `You read one email reply from an Instagram creator to a paid collaboration invite from a skincare brand, and classify it.

intent:
- accept: clearly agrees to go ahead at the fee on the table (or names the same fee).
- counter: names a different fee they want.
- decline: says no to this collaboration.
- opt_out: asks not to be emailed or contacted again.
- question: asks something the brief does not answer and gives no yes or no.
- unclear: anything you cannot read as one of the above ("let me think", "maybe").

fee_inr: the rupee amount the creator is asking for, as an integer (25k = 25000, 1.2L = 120000), or null if none.

terms_outside_brief: short lowercase labels for anything they ask for beyond the fee, deliverables and deadline in the brief, e.g. "exclusivity", "ad usage rights", "advance payment", "a different deadline". Empty when there is none.`;

let anthropic: Anthropic | null = null;

export async function parseReply(text: string, onTable: number): Promise<ParsedReply> {
  const fallback = keywordParse(text);
  if (!process.env.ANTHROPIC_API_KEY) return fallback;
  try {
    anthropic ??= new Anthropic();
    const response = await anthropic.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(ReplySchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Fee currently on the table: ₹${onTable}.\n\nCreator's reply:\n"""\n${text.slice(0, 4000)}\n"""`,
        },
      ],
    });
    const out = response.parsed_output;
    if (response.stop_reason === "refusal" || !out) return { ...fallback, note: "AI could not read it; used keyword rules" };
    return { intent: out.intent, fee: out.fee_inr, terms: out.terms_outside_brief, source: "ai" };
  } catch (err) {
    console.error("Claude parse failed, using keyword rules", err);
    return { ...fallback, note: "AI unavailable; used keyword rules" };
  }
}
