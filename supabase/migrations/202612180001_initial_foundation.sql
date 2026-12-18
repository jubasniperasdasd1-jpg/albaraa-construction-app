-- مكتب البراء للمقاولات
-- Initial cloud foundation. Additive only: does not read, alter, or delete local app data.
-- Apply manually in Supabase SQL Editor only after reviewing this migration and taking a backup.

begin;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  owner_id uuid not null unique references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  legacy_id text,
  name text not null check (length(trim(name)) between 1 and 200),
  client_name text,
  location text,
  contract_type text,
  status text not null default 'planning'
    check (status in ('planning','active','on_hold','completed','cancelled')),
  currency_code char(3),
  budget_minor bigint check (budget_minor is null or budget_minor >= 0),
  start_date date,
  end_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, legacy_id),
  unique (organization_id, id),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table if not exists public.project_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null,
  legacy_id text,
  name text not null check (length(trim(name)) between 1 and 200),
  sort_order integer not null default 0,
  progress_percent numeric(5,2) not null default 0
    check (progress_percent >= 0 and progress_percent <= 100),
  status text not null default 'pending'
    check (status in ('pending','in_progress','completed','blocked')),
  planned_start date,
  planned_end date,
  actual_start date,
  actual_end date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, project_id, legacy_id),
  foreign key (organization_id, project_id)
    references public.projects (organization_id, id) on delete restrict,
  check (planned_end is null or planned_start is null or planned_end >= planned_start),
  check (actual_end is null or actual_start is null or actual_end >= actual_start)
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (length(trim(action)) between 1 and 100),
  entity_type text not null check (length(trim(entity_type)) between 1 and 100),
  entity_id text,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists projects_org_status_idx
  on public.projects (organization_id, status);
create index if not exists project_stages_project_sort_idx
  on public.project_stages (project_id, sort_order);
create index if not exists audit_events_org_created_idx
  on public.audit_events (organization_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
before update on public.projects
for each row execute function public.set_updated_at();

drop trigger if exists project_stages_set_updated_at on public.project_stages;
create trigger project_stages_set_updated_at
before update on public.project_stages
for each row execute function public.set_updated_at();

alter table public.organizations enable row level security;
alter table public.projects enable row level security;
alter table public.project_stages enable row level security;
alter table public.audit_events enable row level security;

-- A single owner account is supported now. The organization boundary permits
-- a future membership model without changing the business records' tenant key.
drop policy if exists organizations_owner_select on public.organizations;
create policy organizations_owner_select
on public.organizations for select to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists organizations_owner_insert on public.organizations;
create policy organizations_owner_insert
on public.organizations for insert to authenticated
with check (owner_id = (select auth.uid()));

drop policy if exists organizations_owner_update on public.organizations;
create policy organizations_owner_update
on public.organizations for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists projects_owner_all on public.projects;
create policy projects_owner_all
on public.projects for all to authenticated
using (exists (
  select 1 from public.organizations o
  where o.id = projects.organization_id and o.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.organizations o
  where o.id = projects.organization_id and o.owner_id = (select auth.uid())
));

drop policy if exists project_stages_owner_all on public.project_stages;
create policy project_stages_owner_all
on public.project_stages for all to authenticated
using (exists (
  select 1 from public.organizations o
  where o.id = project_stages.organization_id and o.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.organizations o
  where o.id = project_stages.organization_id and o.owner_id = (select auth.uid())
));

drop policy if exists audit_events_owner_select on public.audit_events;
create policy audit_events_owner_select
on public.audit_events for select to authenticated
using (exists (
  select 1 from public.organizations o
  where o.id = audit_events.organization_id and o.owner_id = (select auth.uid())
));

drop policy if exists audit_events_owner_insert on public.audit_events;
create policy audit_events_owner_insert
on public.audit_events for insert to authenticated
with check (
  actor_id = (select auth.uid())
  and exists (
    select 1 from public.organizations o
    where o.id = audit_events.organization_id and o.owner_id = (select auth.uid())
  )
);

-- No UPDATE or DELETE policy is intentionally created for audit_events.
revoke all on public.organizations, public.projects, public.project_stages, public.audit_events from anon, public;
grant select, insert, update on public.organizations to authenticated;
grant select, insert, update, delete on public.projects, public.project_stages to authenticated;
grant select, insert on public.audit_events to authenticated;

commit;
