export type InviteStatus =
  | "invited"
  | "in_conversation"
  | "confirmed"
  | "needs_you"
  | "declined"
  | "no_response";

export const TERMINAL: InviteStatus[] = ["confirmed", "needs_you", "declined", "no_response"];

export interface Settings {
  id: number;
  reminder_minutes: number;
  close_minutes: number;
  email_mode: "record" | "resend" | "smtp";
  from_address: string;
  demo_redirect: string | null;
  inbound_domain: string | null;
  inbox_checked_at: string | null;
  inbox_status: string | null;
  updated_at: string;
}

export interface Creator {
  id: string;
  creator_code: string | null;
  name: string;
  email: string;
  handle: string | null;
  followers: number | null;
  er: number | null;
  avg_views: number | null;
  niche: string | null;
  city: string | null;
  standard_fee: number;
  max_fee: number;
  do_not_email: boolean;
  is_sample: boolean;
  created_at: string;
}

export interface Campaign {
  id: string;
  name: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  source_file: string | null;
  product: string | null;
  status: "running" | "paused" | "closed";
  paused_at: string | null;
  reminder_minutes: number;
  close_minutes: number;
  email_mode: string;
  is_sample: boolean;
  created_at: string;
  closed_at: string | null;
  summary_sent_at: string | null;
}

export interface Invitation {
  id: string;
  campaign_id: string;
  creator_id: string;
  invite_code: string;
  standard_fee: number;
  max_fee: number;
  status: InviteStatus;
  offer: number;
  asked_fee: number | null;
  agreed_fee: number | null;
  pending_fee: number | null;
  fee_discussed: boolean;
  counter_used: boolean;
  clarify_used: boolean;
  reminder_sent_at: string | null;
  last_outbound_at: string | null;
  first_reply_at: string | null;
  reply_count: number;
  reason: string | null;
  escalation_terms: string | null;
  last_reply: string | null;
  reply_token: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface Message {
  id: string;
  campaign_id: string;
  invitation_id: string | null;
  direction: "out" | "in";
  kind: string;
  to_email: string | null;
  from_email: string | null;
  subject: string | null;
  body: string | null;
  status: string;
  parsed: ParsedReply | null;
  created_at: string;
}

export interface DeskEvent {
  id: string;
  campaign_id: string;
  invitation_id: string | null;
  text: string;
  created_at: string;
}

export type Intent = "accept" | "decline" | "counter" | "opt_out" | "question" | "unclear";

export interface ParsedReply {
  intent: Intent;
  fee: number | null;
  terms: string[];
  source: "ai" | "keywords";
  note?: string;
}

export interface InvitationWithCreator extends Invitation {
  creator: Creator;
}
