-- Expire paid access after a cancelled subscription's paid-through date,
-- or after a three-day grace period for a past-due renewal.
create or replace function public.expire_paid_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_downgraded integer := 0;
begin
  with expired_subscriptions as (
    update public.subscriptions s
       set status = 'expired'
     where s.status in ('cancelled', 'past_due')
       and s.current_period_end is not null
       and (
         (s.status = 'cancelled' and s.current_period_end <= now())
         or (s.status = 'past_due' and s.current_period_end + interval '3 days' <= now())
       )
    returning s.user_id
  ),
  eligible_users as (
    select distinct es.user_id
      from expired_subscriptions es
     where not exists (
       select 1
         from public.subscriptions active
        where active.user_id = es.user_id
          and (
            (active.status = 'authorized' and (active.current_period_end is null or active.current_period_end > now()))
            or (active.status = 'cancelled' and active.current_period_end > now())
            or (active.status = 'past_due' and active.current_period_end + interval '3 days' > now())
          )
     )
  ),
  downgraded as (
    update public.profiles p
       set plan = 'free'
      from eligible_users e
     where p.id = e.user_id
       and p.plan <> 'free'
    returning p.id
  )
  insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
  select null, 'subscription.access.expired', 'profile', d.id::text,
         jsonb_build_object('reason', 'subscription_period_ended')
    from downgraded d;

  get diagnostics v_downgraded = row_count;
  return v_downgraded;
end;
$$;

revoke execute on function public.expire_paid_subscriptions() from public, anon, authenticated;
grant execute on function public.expire_paid_subscriptions() to service_role;

-- Supabase supports pg_cron. If it is enabled in the project, run this job every 15 minutes.
create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'destrava-expire-paid-subscriptions') then
    perform cron.unschedule('destrava-expire-paid-subscriptions');
  end if;
  perform cron.schedule(
    'destrava-expire-paid-subscriptions',
    '*/15 * * * *',
    'select public.expire_paid_subscriptions();'
  );
end;
$$;
