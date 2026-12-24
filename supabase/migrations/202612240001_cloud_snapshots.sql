-- Full offline-first application snapshots with optimistic concurrency.
-- Additive migration: existing project and local-device data remain untouched.

begin;

create table if not exists public.app_snapshots (
  organization_id uuid primary key
    references public.organizations(id) on delete restrict,
  payload jsonb not null
    check (jsonb_typeof(payload) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);

alter table public.app_snapshots enable row level security;

drop policy if exists app_snapshots_owner_select on public.app_snapshots;
create policy app_snapshots_owner_select
on public.app_snapshots for select to authenticated
using (exists (
  select 1 from public.organizations o
  where o.id = app_snapshots.organization_id
    and o.owner_id = (select auth.uid())
));

drop policy if exists app_snapshots_owner_insert on public.app_snapshots;
create policy app_snapshots_owner_insert
on public.app_snapshots for insert to authenticated
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1 from public.organizations o
    where o.id = app_snapshots.organization_id
      and o.owner_id = (select auth.uid())
  )
);

drop policy if exists app_snapshots_owner_update on public.app_snapshots;
create policy app_snapshots_owner_update
on public.app_snapshots for update to authenticated
using (exists (
  select 1 from public.organizations o
  where o.id = app_snapshots.organization_id
    and o.owner_id = (select auth.uid())
))
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1 from public.organizations o
    where o.id = app_snapshots.organization_id
      and o.owner_id = (select auth.uid())
  )
);

revoke all on public.app_snapshots from anon, public;
grant select on public.app_snapshots to authenticated;

-- Atomic compare-and-swap: a stale device cannot silently overwrite a newer snapshot.
create or replace function public.save_app_snapshot(
  p_organization_id uuid,
  p_payload jsonb,
  p_expected_revision bigint
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision bigint;
  v_updated_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.organizations o
    where o.id = p_organization_id and o.owner_id = auth.uid()
  ) then
    raise exception 'ORGANIZATION_ACCESS_DENIED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) <> 'object'
     or p_payload->>'v' <> '2'
     or jsonb_typeof(p_payload->'projects') <> 'object' then
    raise exception 'INVALID_APP_SNAPSHOT' using errcode = '22023';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'INVALID_EXPECTED_REVISION' using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    begin
      insert into public.app_snapshots
        (organization_id, payload, revision, updated_by)
      values
        (p_organization_id, p_payload, 1, auth.uid())
      returning app_snapshots.revision, app_snapshots.updated_at
        into v_revision, v_updated_at;
    exception when unique_violation then
      raise exception 'SNAPSHOT_REVISION_CONFLICT' using errcode = '40001';
    end;
  else
    update public.app_snapshots s
       set payload = p_payload,
           revision = s.revision + 1,
           updated_by = auth.uid(),
           updated_at = now()
     where s.organization_id = p_organization_id
       and s.revision = p_expected_revision
    returning s.revision, s.updated_at
      into v_revision, v_updated_at;

    if not found then
      raise exception 'SNAPSHOT_REVISION_CONFLICT' using errcode = '40001';
    end if;
  end if;

  return query select v_revision, v_updated_at;
end;
$$;

revoke all on function public.save_app_snapshot(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_app_snapshot(uuid, jsonb, bigint) to authenticated;

commit;
