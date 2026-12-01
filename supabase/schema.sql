-- Glowleaf Creator Desk schema (applied to Supabase project glowleaf-creator-desk)
create extension if not exists pgcrypto;

create table public.settings (
  id int primary key default 1 check (id = 1),
  reminder_minutes int not null default 2,
  close_minutes int not null default 2,
  email_mode text not null default 'record' check (email_mode in ('record','resend')),
  from_address text not null default 'Glowleaf Partnerships <onboarding@resend.dev>',
  demo_redirect text,
  inbound_domain text,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

create table public.creators (
  id uuid primary key default gen_random_uuid(),
  creator_code text, name text not null, email text not null unique, handle text,
  followers int, er numeric, avg_views int, niche text, city text,
  standard_fee int not null default 0, max_fee int not null default 0,
  do_not_email boolean not null default false, is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null, deliverables text not null, post_deadline date not null, manager_email text not null,
  source_file text, status text not null default 'running' check (status in ('running','paused','closed')), paused_at timestamptz,
  reminder_minutes int not null default 2, close_minutes int not null default 2, email_mode text not null default 'record',
  is_sample boolean not null default false, created_at timestamptz not null default now(),
  closed_at timestamptz, summary_sent_at timestamptz
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  creator_id uuid not null references public.creators(id) on delete cascade,
  invite_code text not null, standard_fee int not null, max_fee int not null,
  status text not null default 'invited' check (status in ('invited','in_conversation','confirmed','needs_you','declined','no_response')),
  offer int not null, asked_fee int, agreed_fee int, pending_fee int,
  fee_discussed boolean not null default false, counter_used boolean not null default false, clarify_used boolean not null default false,
  reminder_sent_at timestamptz, last_outbound_at timestamptz, first_reply_at timestamptz,
  reply_count int not null default 0, reason text, escalation_terms text, last_reply text,
  reply_token text not null unique default encode(gen_random_bytes(9), 'hex'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz
);
create index on public.invitations (campaign_id);
create index on public.invitations (creator_id);
create index on public.invitations (status);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete cascade,
  direction text not null check (direction in ('out','in')), kind text not null,
  to_email text, from_email text, subject text, body text, status text not null default 'logged', parsed jsonb,
  created_at timestamptz not null default now()
);
create index on public.messages (campaign_id);
create index on public.messages (invitation_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete cascade,
  text text not null, created_at timestamptz not null default now()
);
create index on public.events (campaign_id);
create index on public.events (invitation_id);

-- The app reaches Supabase only from server routes; the key is never sent to the browser.
do $$
declare t text;
begin
  foreach t in array array['settings','creators','campaigns','invitations','messages','events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "desk server access" on public.%I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Settings: inbox polling status
alter table public.settings add column if not exists inbox_checked_at timestamptz;
alter table public.settings add column if not exists inbox_status text;
alter table public.settings drop constraint if exists settings_email_mode_check;
alter table public.settings add constraint settings_email_mode_check check (email_mode in ('record','resend','smtp'));

-- Emails already read from the Gmail inbox, so each reply is handled once
create table public.inbound_seen (
  message_id text primary key, from_email text, subject text,
  invitation_id uuid references public.invitations(id) on delete set null,
  outcome text, received_at timestamptz, created_at timestamptz not null default now()
);
alter table public.inbound_seen enable row level security;
create policy "desk server access" on public.inbound_seen for all to anon, authenticated using (true) with check (true);

-- Optional product per campaign
alter table public.campaigns add column if not exists product text;
