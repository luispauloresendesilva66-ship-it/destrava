-- Phase 2 hardening: serialized checkout intent and atomic recurring-payment reconciliation.
create or replace function public.create_checkout_intent(
  p_user_id uuid,
  p_plan text,
  p_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.subscriptions%rowtype;
  v_created public.subscriptions%rowtype;
begin
  if p_plan <> 'gold' or p_amount <> 39.99 or p_currency <> 'BRL' then
    raise exception 'Produto ou preço não permitido.';
  end if;

  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Perfil não encontrado.';
  end if;

  select * into v_existing
    from public.subscriptions
   where user_id = p_user_id
     and (
       status in ('pending', 'authorized', 'past_due')
       or (status = 'cancelled' and current_period_end > now())
     )
   order by created_at desc
   limit 1
   for update;

  if found then
    return jsonb_build_object(
      'created', false,
      'reason', 'existing_subscription',
      'status', v_existing.status,
      'subscription_id', v_existing.id
    );
  end if;

  insert into public.subscriptions(
    user_id, provider, plan, status, billing_mode, amount, currency
  ) values (
    p_user_id, 'mercadopago', 'gold', 'pending', 'recurring', 39.99, 'BRL'
  )
  returning * into v_created;

  return jsonb_build_object('created', true, 'subscription_id', v_created.id);
end;
$$;

create or replace function public.apply_subscription_payment_event(
  p_subscription_id uuid,
  p_provider_payment_id text,
  p_status text,
  p_amount numeric,
  p_currency text,
  p_approved_at timestamptz,
  p_status_detail text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subscription public.subscriptions%rowtype;
  v_existing public.payments%rowtype;
  v_other_plan text;
  v_payment_id uuid;
begin
  if p_status not in ('pending', 'approved', 'rejected', 'cancelled', 'refunded', 'charged_back', 'in_process') then
    raise exception 'Status de pagamento inválido.';
  end if;
  if p_amount < 0 or p_currency <> 'BRL' or p_provider_payment_id is null then
    raise exception 'Dados de pagamento inválidos.';
  end if;

  select * into v_subscription
    from public.subscriptions
   where id = p_subscription_id
   for update;
  if not found then
    raise exception 'Assinatura não encontrada.';
  end if;
  if p_amount <> v_subscription.amount or p_currency <> v_subscription.currency then
    raise exception 'Valor ou moeda do pagamento não confere com a assinatura.';
  end if;

  select * into v_existing
    from public.payments
   where provider_payment_id = p_provider_payment_id
   for update;
  if found and (v_existing.user_id is distinct from v_subscription.user_id or v_existing.subscription_id is distinct from v_subscription.id) then
    raise exception 'Pagamento já associado a outro usuário ou assinatura.';
  end if;

  insert into public.payments(
    user_id, subscription_id, provider, provider_payment_id, payment_type,
    plan_granted, status, amount, currency, approved_at, refunded_at,
    raw_status_detail, metadata
  ) values (
    v_subscription.user_id, v_subscription.id, 'mercadopago', p_provider_payment_id,
    'subscription', v_subscription.plan, p_status, p_amount, p_currency,
    case when p_status = 'approved' then coalesce(p_approved_at, now()) else null end,
    case when p_status in ('refunded', 'charged_back') then now() else null end,
    p_status_detail, coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (provider_payment_id) do update set
    status = excluded.status,
    amount = excluded.amount,
    currency = excluded.currency,
    approved_at = excluded.approved_at,
    refunded_at = excluded.refunded_at,
    raw_status_detail = excluded.raw_status_detail,
    metadata = excluded.metadata,
    updated_at = now()
  returning id into v_payment_id;

  if p_status = 'approved'
     and v_subscription.status in ('pending', 'authorized', 'past_due')
     and not v_subscription.cancel_at_period_end then
    update public.subscriptions set status = 'authorized' where id = v_subscription.id;
    update public.profiles set plan = v_subscription.plan where id = v_subscription.user_id;
  elsif p_status = 'approved' and v_subscription.status = 'cancelled' then
    -- A payment can be approved after the cancellation request/webhook. Keep the
    -- cancellation, but never discard the paid month represented by that charge.
    update public.subscriptions
       set current_period_end = greatest(
         coalesce(current_period_end, coalesce(p_approved_at, now())),
         coalesce(p_approved_at, now()) + interval '1 month'
       )
     where id = v_subscription.id;
    update public.profiles set plan = v_subscription.plan where id = v_subscription.user_id;
    insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
    values (null, 'subscription.payment.approved_after_cancel', 'subscription', v_subscription.id::text,
            jsonb_build_object('paymentId', v_payment_id, 'providerPaymentId', p_provider_payment_id));
  elsif p_status = 'rejected' and v_subscription.status in ('pending', 'authorized') then
    update public.subscriptions set status = 'past_due' where id = v_subscription.id;
  elsif p_status in ('refunded', 'charged_back') then
    update public.subscriptions set status = 'expired' where id = v_subscription.id;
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
    values (null, 'subscription.payment.reversed', 'subscription', v_subscription.id::text,
            jsonb_build_object('paymentId', v_payment_id, 'providerPaymentId', p_provider_payment_id, 'status', p_status));
  end if;

  return jsonb_build_object('ok', true, 'payment_id', v_payment_id, 'status', p_status);
end;
$$;

revoke execute on function public.create_checkout_intent(uuid, text, numeric, text) from public, anon, authenticated;
revoke execute on function public.apply_subscription_payment_event(uuid, text, text, numeric, text, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_checkout_intent(uuid, text, numeric, text) to service_role;
grant execute on function public.apply_subscription_payment_event(uuid, text, text, numeric, text, timestamptz, text, jsonb) to service_role;
