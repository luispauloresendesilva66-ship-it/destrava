-- Destrava Phase 2: billing, refunds and administrative audit.
-- All writes are performed by trusted Edge Functions using the service role.
-- Never expose provider credentials or grant direct client writes to these tables.

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'mercadopago' check (provider in ('mercadopago')),
  provider_subscription_id text unique,
  plan text not null check (plan in ('gold', 'platinum')),
  status text not null default 'pending'
    check (status in ('pending', 'authorized', 'paused', 'cancelled', 'expired', 'past_due')),
  billing_mode text not null check (billing_mode in ('recurring', 'manual_monthly', 'one_time')),
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  current_period_start timestamptz,
  current_period_end timestamptz,
  next_payment_at timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end is null or current_period_start is null or current_period_end > current_period_start)
);

create index subscriptions_user_status_idx on public.subscriptions(user_id, status);
create index subscriptions_period_end_idx on public.subscriptions(current_period_end);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  provider text not null default 'mercadopago' check (provider in ('mercadopago')),
  provider_payment_id text not null unique,
  payment_type text not null check (payment_type in ('subscription', 'certificate', 'gold_combo', 'upgrade')),
  plan_granted text check (plan_granted in ('gold', 'platinum')),
  status text not null check (status in ('pending', 'approved', 'rejected', 'cancelled', 'refunded', 'charged_back', 'in_process')),
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  approved_at timestamptz,
  refunded_at timestamptz,
  raw_status_detail text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index payments_user_created_idx on public.payments(user_id, created_at desc);
create index payments_subscription_idx on public.payments(subscription_id);

-- Webhook deliveries are persisted before processing. provider_event_id is the idempotency key.
create table public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mercadopago' check (provider in ('mercadopago')),
  provider_event_id text not null,
  event_type text not null,
  resource_id text,
  payload jsonb not null,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processing', 'processed', 'ignored', 'failed')),
  attempts int not null default 0 check (attempts >= 0),
  last_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

create index payment_webhook_pending_idx
  on public.payment_webhook_events(processing_status, received_at)
  where processing_status in ('received', 'failed');

create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete restrict,
  reason text not null check (char_length(trim(reason)) between 5 and 2000),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'processing', 'refunded', 'failed')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  provider_refund_id text unique,
  admin_note text,
  updated_at timestamptz not null default now()
);

-- Prevent concurrent duplicate requests for the same payment while an earlier request
-- is still being reviewed or has already been processed.
create unique index refund_requests_one_active_per_payment_idx
  on public.refund_requests(payment_id)
  where status in ('requested', 'approved', 'processing', 'refunded');

create index refund_requests_status_idx on public.refund_requests(status, requested_at);
create index refund_requests_user_idx on public.refund_requests(user_id, requested_at desc);

create table public.admin_audit_logs (
  id bigserial primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_logs_created_idx on public.admin_audit_logs(created_at desc);
create index admin_audit_logs_actor_idx on public.admin_audit_logs(actor_user_id, created_at desc);

-- The browser cannot read or write billing internals. Admin UI will use authenticated,
-- role-checked Edge Functions; service role access is explicit.
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.refund_requests enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.subscriptions, public.payments, public.payment_webhook_events,
  public.refund_requests, public.admin_audit_logs from anon, authenticated;

grant usage on schema public to service_role;
grant all on public.subscriptions, public.payments, public.payment_webhook_events,
  public.refund_requests, public.admin_audit_logs to service_role;
grant usage, select on sequence public.admin_audit_logs_id_seq to service_role;

-- Keep updated_at consistent even when changes originate in trusted functions.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
grant execute on function public.set_updated_at() to service_role;

create trigger subscriptions_set_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();
create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();
create trigger refund_requests_set_updated_at before update on public.refund_requests
  for each row execute function public.set_updated_at();
