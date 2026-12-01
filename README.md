# Glowleaf Creator Desk

Upload a creator list, and the desk emails every creator, negotiates their fee within your approved limits, escalates anything outside the brief, follows up once, and emails you one summary when every creator is accounted for.

Next.js 16 on Vercel, Supabase Postgres, optional Claude for reading replies and optional Resend for real email.

## How the desk negotiates

1. Each creator is invited at their **standard fee**.
2. A fee **up to the approved max** is agreed, then the desk waits for an explicit yes.
3. Above the max: **one counter at the max**, then a polite no.
4. Exclusivity, ad usage, advance payment or anything else outside the brief goes to **you** (an escalation email, plus a holding reply to the creator). It is never agreed or refused for you. From **Your decisions** on the dashboard you can:
   - **Approve terms** at a fee you set, which confirms the deal,
   - **Offer without them** at a fee, which puts the creator back into the normal negotiation (reopening the campaign if needed, with an updated summary when it closes again), or
   - **Decline**, which sends a polite no.
   Each choice emails the creator, with an optional note from you.
5. "Stop emailing me" puts the creator on a do-not-email list.
6. An unclear reply gets one clarification; a second unclear reply counts as no.
7. Silence gets one reminder, then the invite is marked no response (timing under **Timing and email**).
8. When every creator is accounted for, the manager gets one summary email.

### Pause and close

- **Pause reminders** stops reminders and no-response closing. Replies are still answered. **Resume** restarts the waiting clock from that moment, so nobody gets an instant reminder.
- **Close now** ends every invite still in conversation (marked "Closed early by you"), optionally emails those creators that the campaign has closed, and sends the summary. Confirmed deals and decisions waiting on you are left as they are.

## Screens

- **Campaigns**: live dashboard per campaign with outcomes, fee positions, decisions waiting on you, the email log and a "reply as creator" box for testing without real email.
- **Find creators**: everyone you've invited, with filters, gallery/list views, roster and CSV export.
- **Reports**: overview, campaigns, creator leaderboard and cohorts, by period, with CSV and print-to-PDF.
- **Upload list**: drop an `.xlsx` with `Creators` and `Invitations` sheets (download the template on that page). Every row is checked first; one error means nobody is emailed.
- **Timing and email**: reminder timing presets, record-only vs Resend, a demo inbox redirect and the inbound reply domain.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in SUPABASE_URL and SUPABASE_KEY
npm run seed                 # optional: three fictional sample campaigns
npm run dev
```

The database schema lives in `supabase/schema.sql`. Apply it once to a new Supabase project.

### Environment variables

| Name | Required | What it does |
| --- | --- | --- |
| `SUPABASE_URL` | yes | Your Supabase project URL |
| `SUPABASE_KEY` | yes | Publishable/anon key, used only on the server |
| `APP_URL` | recommended | Public URL, used in escalation emails |
| `ANTHROPIC_API_KEY` | no | Claude reads replies; keyword rules otherwise |
| `RESEND_API_KEY` | no | Needed when Email mode is "Send through Resend" |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | no | Gmail account and app password, for "Send through Gmail" (reaches any address, about 500 emails a day) |

### The once-a-minute check

Supabase `pg_cron` calls `GET /api/tick` every minute to send reminders and close silent invites. Any open dashboard also calls it. It is safe to call often.

### Inbound replies

With Gmail sending, the every-minute check also reads the Gmail inbox (IMAP, same app password, opened read-only) for replies whose subject carries an `[INV-xxx]` tag from a creator on your lists, and continues each negotiation automatically. Each email is handled once (tracked in `inbound_seen`). IMAP must be enabled for the Google account.

Alternatively, 
Point an inbound-email webhook (Resend inbound, Cloudflare Email Workers, etc.) at `POST /api/inbound` with JSON containing `to`, `from`, `subject` and `text`. Replies are matched by the `reply+token@your-domain` address, or by the `[INV-xxx]` subject tag plus the sender.

## Access

There is no login. Anyone with the URL can view and use the desk, the same as the original. Add Vercel deployment protection or an auth layer before using it with real creators.
