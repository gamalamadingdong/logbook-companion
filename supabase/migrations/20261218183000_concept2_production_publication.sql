create table public.c2_production_publications (
  workout_id uuid primary key references public.workout_logs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null default gen_random_uuid(),
  account_id text not null,
  status text not null default 'outcome_unknown' check (status in ('outcome_unknown', 'rejected', 'published')),
  result_id bigint unique check (result_id > 0),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.c2_production_publications enable row level security;
revoke all on public.c2_production_publications from public, anon, authenticated;
grant select, insert, update on public.c2_production_publications to service_role;

create function public.claim_c2_production_publication(
  p_user_id uuid, p_workout_id uuid, p_updated_at timestamptz, p_payload jsonb, p_account_id text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  connection public.user_integrations;
  claim public.c2_production_publications;
begin
  select * into connection from public.user_integrations
    where user_id = p_user_id for share;
  if p_account_id is null or connection.concept2_user_id is distinct from p_account_id
    or connection.concept2_token is null
    or connection.concept2_expires_at is null or connection.concept2_expires_at <= now() + interval '30 seconds'
  then return null; end if;

  perform 1 from public.workout_logs
    where id = p_workout_id and user_id = p_user_id and updated_at = p_updated_at
      and source = 'manual' and raw_data->>'source' = 'general_manual_entry'
      and external_id is null and c2_published_at is null
      and not exists (select 1 from public.c2_development_publications d
        where d.workout_id = p_workout_id and d.status in ('published', 'outcome_unknown'))
    for update;
  if not found then return null; end if;

  insert into public.c2_production_publications as previous (workout_id, user_id, account_id, payload)
    values (p_workout_id, p_user_id, connection.concept2_user_id, p_payload)
    on conflict (workout_id) do update set
      attempt_id = gen_random_uuid(), status = 'outcome_unknown', account_id = excluded.account_id,
      payload = excluded.payload, created_at = now()
    where previous.status = 'rejected' and previous.result_id is null
    returning * into claim;
  if not found then return null; end if;
  return jsonb_build_object('attempt_id', claim.attempt_id, 'access_token', connection.concept2_token,
    'account_id', connection.concept2_user_id);
end;
$$;

-- Hold imports carrying the marker of a pending publication until the exact-ID
-- check links the original workout. This covers both webhook and polling inserts.
create function public.hold_pending_c2_import() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  original_id uuid;
begin
  if new.raw_data->>'comments' ~ '^Logbook Companion workout ID: [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    original_id := right(new.raw_data->>'comments', 36)::uuid;
    perform 1 from public.workout_logs where id = original_id and user_id = new.user_id for update;
    if found and exists (
      select 1 from public.c2_production_publications
      where workout_id = original_id and user_id = new.user_id and status <> 'rejected'
    ) then return null; end if;
  end if;
  return new;
end;
$$;

create trigger hold_pending_c2_import before insert on public.workout_logs
for each row when (new.source = 'concept2') execute function public.hold_pending_c2_import();

create function public.guard_c2_production_workout_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (to_jsonb(new) - array['template_id','updated_at','external_id','c2_published_at'])
      is distinct from (to_jsonb(old) - array['template_id','updated_at','external_id','c2_published_at'])
    and exists (select 1 from public.c2_production_publications
      where workout_id = old.id and status <> 'rejected')
  then raise exception 'This Concept2 publication has locked the saved workout measurements'; end if;
  return new;
end;
$$;

create trigger guard_c2_production_workout_edit before update on public.workout_logs
for each row when (old.source = 'manual') execute function public.guard_c2_production_workout_edit();

create function public.finish_c2_production_publication(p_user_id uuid, p_workout_id uuid, p_result_id bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.user_integrations where user_id = p_user_id for share;
  if not found then return false; end if;

  perform 1 from public.workout_logs where id = p_workout_id and user_id = p_user_id
    and external_id is null and c2_published_at is null for update;
  if not found then return exists (
    select 1 from public.c2_production_publications where workout_id = p_workout_id
      and user_id = p_user_id and result_id = p_result_id and status = 'published'
  ); end if;

  update public.c2_production_publications p set status = 'published'
    where p.workout_id = p_workout_id and p.user_id = p_user_id
      and p.result_id = p_result_id and p.status = 'outcome_unknown'
      and exists (select 1 from public.user_integrations i
        where i.user_id = p_user_id and i.concept2_user_id = p.account_id);
  if not found then return false; end if;

  update public.workout_logs set external_id = p_result_id::text, c2_published_at = now()
    where id = p_workout_id and user_id = p_user_id;
  return true;
end;
$$;

revoke all on function public.claim_c2_production_publication(uuid,uuid,timestamptz,jsonb,text),
  public.finish_c2_production_publication(uuid,uuid,bigint),
  public.hold_pending_c2_import(), public.guard_c2_production_workout_edit()
  from public, anon, authenticated;
grant execute on function public.claim_c2_production_publication(uuid,uuid,timestamptz,jsonb,text),
  public.finish_c2_production_publication(uuid,uuid,bigint) to service_role;
