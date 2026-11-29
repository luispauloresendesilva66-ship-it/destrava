-- Phase 2 hardening: atomic claims and transactional refund/subscription reconciliation.
alter table public.payment_webhook_events
  add column if not exists processing_started_at timestamptz;

alter table public.refund_requests
  add column if not exists processing_started_at timestamptz;

create or replace function public.claim_payment_webhook_event(
  p_provider_event_id text,
  p_event_type text,
  p_resource_id text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.payment_webhook_events%rowtype;
begin
  insert into public.payment_webhook_events(
    provider, provider_event_id, event_type, resource_id, payload, processing_status
  ) values (
    'mercadopago', p_provider_event_id, p_event_type, p_resource_id, coalesce(p_payload, '{}'::jsonb), 'received'
  )
  on conflict (provider, provider_event_id) do nothing;

  select * into v_event
    from public.payment_webhook_events
   where provider = 'mercadopago' and provider_event_id = p_provider_event_id
   for update;

  if not found then
    raise exception 'Webhook event could not be claimed';
  end if;

  if v_event.processing_status in ('processed', 'ignored') then
    return jsonb_build_object('claimed', false, 'event_id', v_event.id, 'status', v_event.processing_status);
  end if;

  if v_event.processing_status = 'processing'
     and v_event.processing_started_at > now() - interval '5 minutes' then
    return jsonb_build_object('claimed', false, 'event_id', v_event.id, 'status', 'processing');
  end if;

  update public.payment_webhook_events
     set processing_status = 'processing',
         processing_started_at = now(),
         attempts = attempts + 1,
         last_error = null
   where id = v_event.id;

  return jsonb_build_object('claimed', true, 'event_id', v_event.id, 'status', 'processing');
end;
$$;

create or replace function public.claim_refund_request(
  p_request_id uuid,
  p_actor_id uuid,
  p_action text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.refund_requests%rowtype;
  v_payment public.payments%rowtype;
begin
  if p_action not in ('approve', 'reject') then
    raise exception 'Ação inválida.';
  end if;
  if not exists (select 1 from public.profiles where id = p_actor_id and role = 'admin') then
    raise exception 'Acesso restrito à administração.';
  end if;

  select * into v_request
    from public.refund_requests
   where id = p_request_id
   for update;
  if not found then
    raise exception 'Solicitação não encontrada.';
  end if;

  if p_action = 'reject' then
    if v_request.status not in ('requested', 'failed') then
      return jsonb_build_object('claimed', false, 'status', v_request.status);
    end if;
    update public.refund_requests
       set status = 'rejected', reviewed_at = now(), reviewed_by = p_actor_id,
           admin_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
           processing_started_at = null
     where id = p_request_id;
    insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
    values (p_actor_id, 'refund.rejected', 'refund_request', p_request_id::text,
            jsonb_build_object('paymentId', v_request.payment_id, 'note', left(coalesce(p_note, ''), 1000)));
    return jsonb_build_object('claimed', true, 'status', 'rejected');
  end if;

  select * into v_payment from public.payments where id = v_request.payment_id for update;
  if not found then
    raise exception 'Pagamento não encontrado.';
  end if;
  if v_payment.payment_type = 'subscription' then
    raise exception 'Reembolso de assinatura exige análise manual da política de período e cancelamento.';
  end if;
  if v_payment.status <> 'approved' then
    raise exception 'O pagamento não está elegível para reembolso.';
  end if;
  if v_request.status not in ('requested', 'failed', 'processing') then
    return jsonb_build_object('claimed', false, 'status', v_request.status);
  end if;
  if v_request.status = 'processing'
     and v_request.processing_started_at > now() - interval '5 minutes' then
    return jsonb_build_object('claimed', false, 'status', 'processing');
  end if;

  update public.refund_requests
     set status = 'processing', processing_started_at = now(),
         reviewed_by = p_actor_id, admin_note = nullif(left(trim(coalesce(p_note, '')), 1000), '')
   where id = p_request_id;
  insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
  values (p_actor_id, 'refund.processing', 'refund_request', p_request_id::text,
          jsonb_build_object('paymentId', v_request.payment_id));
  return jsonb_build_object(
    'claimed', true, 'status', 'processing',
    'payment_id', v_payment.id,
    'provider_payment_id', v_payment.provider_payment_id,
    'payment_type', v_payment.payment_type
  );
end;
$$;

create or replace function public.fail_refund_request(
  p_request_id uuid,
  p_actor_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.refund_requests
     set status = 'failed', processing_started_at = null,
         reviewed_by = p_actor_id, admin_note = left(coalesce(p_reason, 'Falha no provedor.'), 1000)
   where id = p_request_id and status = 'processing';
  insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
  values (p_actor_id, 'refund.failed', 'refund_request', p_request_id::text,
          jsonb_build_object('reason', left(coalesce(p_reason, ''), 500)));
end;
$$;

create or replace function public.finalize_refund_request(
  p_request_id uuid,
  p_actor_id uuid,
  p_provider_refund_id text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.refund_requests%rowtype;
begin
  select * into v_request
    from public.refund_requests
   where id = p_request_id
   for update;
  if not found then
    raise exception 'Solicitação não encontrada.';
  end if;

  if v_request.status = 'refunded' and v_request.provider_refund_id = p_provider_refund_id then
    return jsonb_build_object('ok', true, 'status', 'refunded', 'idempotent', true);
  end if;
  if v_request.status <> 'processing' then
    raise exception 'Solicitação não está em processamento.';
  end if;
  if p_provider_refund_id is null or trim(p_provider_refund_id) = '' then
    raise exception 'Identificador do reembolso inválido.';
  end if;

  update public.payments
     set status = 'refunded', refunded_at = now()
   where id = v_request.payment_id and status = 'approved';
  if not found then
    if not exists (select 1 from public.payments where id = v_request.payment_id and status = 'refunded') then
      raise exception 'Pagamento não pode ser marcado como reembolsado.';
    end if;
  end if;

  update public.refund_requests
     set status = 'refunded', reviewed_at = now(), reviewed_by = p_actor_id,
         provider_refund_id = p_provider_refund_id,
         admin_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
         processing_started_at = null
   where id = p_request_id;

  insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
  values (p_actor_id, 'refund.processed', 'refund_request', p_request_id::text,
          jsonb_build_object('paymentId', v_request.payment_id, 'providerRefundId', p_provider_refund_id));
  return jsonb_build_object('ok', true, 'status', 'refunded', 'providerRefundId', p_provider_refund_id);
end;
$$;

create or replace function public.sync_subscription_from_provider(
  p_subscription_id uuid,
  p_provider_subscription_id text,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_next_payment_at timestamptz,
  p_status_detail text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subscription public.subscriptions%rowtype;
  v_status text;
  v_latest_payment_status text;
  v_other_plan text;
begin
  if p_status not in ('pending', 'authorized', 'paused', 'cancelled', 'expired', 'past_due') then
    raise exception 'Status de assinatura inválido.';
  end if;

  select * into v_subscription
    from public.subscriptions
   where id = p_subscription_id
   for update;
  if not found then
    raise exception 'Assinatura não encontrada.';
  end if;

  v_status := p_status;
  if p_status = 'authorized' then
    if v_subscription.status in ('cancelled', 'expired') or v_subscription.cancel_at_period_end then
      v_status := case when v_subscription.status = 'expired' then 'expired' else 'cancelled' end;
    else
      select status into v_latest_payment_status
        from public.payments
       where subscription_id = p_subscription_id
       order by created_at desc
       limit 1;
      if v_latest_payment_status = 'approved' then
        v_status := 'authorized';
      elsif v_latest_payment_status in ('refunded', 'charged_back') then
        v_status := 'expired';
      elsif v_latest_payment_status = 'rejected'
         or v_subscription.status in ('authorized', 'past_due') then
        -- Existing paid access enters the configured grace period if the latest renewal is not approved.
        v_status := 'past_due';
      else
        -- A preapproval being authorized is not itself proof that the first charge was paid.
        v_status := 'pending';
      end if;
    end if;
  end if;

  update public.subscriptions
     set provider_subscription_id = coalesce(p_provider_subscription_id, provider_subscription_id),
         status = v_status,
         current_period_start = coalesce(p_period_start, current_period_start),
         current_period_end = coalesce(p_period_end, current_period_end),
         next_payment_at = p_next_payment_at,
         cancelled_at = case when v_status = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end,
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('status_detail', p_status_detail)
   where id = p_subscription_id;

  if v_status = 'authorized' then
    update public.profiles set plan = v_subscription.plan where id = v_subscription.user_id;
  elsif v_status = 'expired' and v_subscription.status <> 'expired' then
    select plan into v_other_plan
      from public.subscriptions
     where user_id = v_subscription.user_id
       and id <> v_subscription.id
       and (
         (status = 'authorized' and (current_period_end is null or current_period_end > now()))
         or (status = 'cancelled' and current_period_end > now())
         or (status = 'past_due' and current_period_end + interval '3 days' > now())
       )
     order by current_period_end desc nulls last
     limit 1;
    update public.profiles
       set plan = coalesce(v_other_plan, 'free')
     where id = v_subscription.user_id;
    insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
    values (null, 'subscription.access.expired', 'subscription', v_subscription.id::text,
            jsonb_build_object('reason', 'provider_or_payment_expired'));
  end if;

  return v_status;
end;
$$;

revoke execute on function public.claim_payment_webhook_event(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.claim_refund_request(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.fail_refund_request(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.finalize_refund_request(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.sync_subscription_from_provider(uuid, text, text, timestamptz, timestamptz, timestamptz, text) from public, anon, authenticated;

grant execute on function public.claim_payment_webhook_event(text, text, text, jsonb) to service_role;
grant execute on function public.claim_refund_request(uuid, uuid, text, text) to service_role;
grant execute on function public.fail_refund_request(uuid, uuid, text) to service_role;
grant execute on function public.finalize_refund_request(uuid, uuid, text, text) to service_role;
grant execute on function public.sync_subscription_from_provider(uuid, text, text, timestamptz, timestamptz, timestamptz, text) to service_role;
