-- Atomic administrator plan changes: update + audit either both commit or both roll back.
create or replace function public.admin_set_profile_plan(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_plan text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_previous_plan text;
begin
  if p_actor_id is null or p_target_user_id is null then
    raise exception 'Identificador inválido.';
  end if;
  if p_actor_id = p_target_user_id then
    raise exception 'Não é permitido alterar o próprio plano.';
  end if;
  if p_plan not in ('free', 'gold', 'platinum') then
    raise exception 'Plano inválido.';
  end if;
  if not exists (select 1 from public.profiles where id = p_actor_id and role = 'admin') then
    raise exception 'Acesso restrito à administração.';
  end if;

  select plan into v_previous_plan from public.profiles where id = p_target_user_id for update;
  if not found then
    raise exception 'Aluno não encontrado.';
  end if;

  update public.profiles set plan = p_plan where id = p_target_user_id;
  insert into public.admin_audit_logs(actor_user_id, action, target_type, target_id, details)
  values (
    p_actor_id,
    'profile.plan.changed',
    'profile',
    p_target_user_id::text,
    jsonb_build_object('previousPlan', v_previous_plan, 'newPlan', p_plan, 'source', 'admin-dashboard')
  );
end;
$$;

revoke execute on function public.admin_set_profile_plan(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_profile_plan(uuid, uuid, text) to service_role;
