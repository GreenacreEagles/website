-- Website administrator module grants, delegated user management, and role-assignment grants.
-- Reuses existing roles, permissions and RPCs. Does not delete operational records.

begin;

insert into public.permissions (key, name, description, is_active)
values
  ('website.admin', 'Website administrator', 'Access the website administration portal', true),
  ('website.news', 'News', 'Manage news articles', true),
  ('website.events', 'Upcoming Events', 'Manage events and tickets', true),
  ('website.gallery', 'Gallery', 'Manage gallery albums', true),
  ('website.sponsors', 'Sponsors', 'Manage sponsors', true),
  ('website.social', 'Social Media', 'Manage social profiles and posts', true),
  ('website.settings', 'Website Settings', 'Manage club information and registration links', true),
  ('website.users', 'User Management', 'Manage website administrators and module access', true)
on conflict (key) do update
set name = excluded.name,
    description = excluded.description,
    is_active = true;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.key in ('club_admin', 'club_administrator', 'super_administrator')
  and p.key in (
    'website.admin', 'website.news', 'website.events', 'website.gallery',
    'website.sponsors', 'website.social', 'website.settings', 'website.users',
    'users.read', 'users.manage', 'roles.assign', 'roles.manage'
  )
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'website.admin'
where r.key = 'website_admin'
on conflict do nothing;

-- Website-only administrators keep portal entry through website.admin.
-- Broad module permissions stay on club/super administrators only.
delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and r.key = 'website_admin'
  and p.key in (
    'website.news', 'website.events', 'website.gallery', 'website.sponsors',
    'website.social', 'website.settings', 'website.users',
    'website_settings.manage', 'content.manage', 'gallery.manage',
    'events.manage', 'events.view', 'events.orders.read', 'events.tickets.scan',
    'events.tickets.redeem', 'social_profiles.manage', 'social_profiles.view',
    'social_posts.manage', 'social_posts.view', 'sponsors.manage', 'sponsors.view'
  );

create table if not exists public.website_admin_modules (
  user_id uuid not null references public.profiles(id) on delete cascade,
  module_key text not null check (module_key in ('news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, module_key)
);

alter table public.website_admin_modules enable row level security;

drop policy if exists website_admin_modules_read on public.website_admin_modules;
create policy website_admin_modules_read
on public.website_admin_modules
for select
to authenticated
using (
  user_id = (select auth.uid())
  or app_private.has_permission('users.read')
  or app_private.has_website_module('users')
  or app_private.has_permission('*')
);

grant select on public.website_admin_modules to authenticated;
revoke insert, update, delete on public.website_admin_modules from anon, authenticated;

create or replace function app_private.is_full_website_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.profiles p on p.id = a.user_id
    where a.user_id = (select auth.uid())
      and p.account_status = 'active'
      and r.is_active
      and r.key in ('club_admin', 'club_administrator', 'super_administrator')
      and a.status = 'active'
      and a.revoked_at is null
      and a.starts_at <= now()
      and (a.ends_at is null or a.ends_at > now())
      and a.team_id is null
      and a.season_id is null
      and not exists (select 1 from public.managed_child_accounts c where c.child_user_id = a.user_id)
  )
  or app_private.has_permission('*');
$$;

create or replace function app_private.is_website_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.is_full_website_admin()
  or exists (
    select 1
    from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.profiles p on p.id = a.user_id
    where a.user_id = (select auth.uid())
      and p.account_status = 'active'
      and r.key = 'website_admin'
      and r.is_active
      and a.status = 'active'
      and a.revoked_at is null
      and a.starts_at <= now()
      and (a.ends_at is null or a.ends_at > now())
      and a.team_id is null
      and a.season_id is null
      and not exists (select 1 from public.managed_child_accounts c where c.child_user_id = a.user_id)
  );
$$;

create or replace function app_private.has_website_module(module_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    app_private.is_full_website_admin()
    or (
      app_private.is_website_admin()
      and exists (
        select 1
        from public.website_admin_modules grant_row
        where grant_row.user_id = (select auth.uid())
          and grant_row.module_key = has_website_module.module_key
      )
    );
$$;

create or replace function public.has_website_module(module_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.has_website_module(module_key);
$$;

create or replace function public.get_own_website_modules()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when app_private.is_full_website_admin() then
      array['news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users']
    when app_private.is_website_admin() then
      coalesce((
        select array_agg(module_key order by module_key)
        from public.website_admin_modules
        where user_id = (select auth.uid())
      ), array[]::text[])
    else array[]::text[]
  end;
$$;

revoke all on function app_private.is_full_website_admin() from public, anon;
revoke all on function app_private.has_website_module(text) from public, anon;
grant execute on function app_private.is_full_website_admin() to authenticated, service_role;
grant execute on function app_private.is_website_admin() to authenticated, service_role;
grant execute on function app_private.has_website_module(text) to authenticated, service_role;
grant execute on function public.has_website_module(text) to authenticated, service_role;
grant execute on function public.get_own_website_modules() to authenticated, service_role;

-- Existing website administrators currently have all content modules. Keep that access
-- until a user manager saves a narrower set. User Management is not granted automatically.
insert into public.website_admin_modules (user_id, module_key)
select distinct a.user_id, module_key
from public.user_role_assignments a
join public.roles r on r.id = a.role_id
cross join unnest(array['news', 'events', 'gallery', 'sponsors', 'social', 'settings']) as module_key
where r.key = 'website_admin'
  and a.status = 'active'
  and a.revoked_at is null
  and a.team_id is null
  and a.season_id is null
on conflict do nothing;

-- Keep the current operator able to manage users if they already hold an administration role.
insert into public.website_admin_modules (user_id, module_key)
select '98e5b4f5-83d3-4a98-b85c-2580e117fb71'::uuid, module_key
from unnest(array['news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users']) as module_key
where exists (
  select 1
  from public.user_role_assignments a
  join public.roles r on r.id = a.role_id
  where a.user_id = '98e5b4f5-83d3-4a98-b85c-2580e117fb71'::uuid
    and a.status = 'active'
    and a.revoked_at is null
    and r.key in ('website_admin', 'club_admin', 'club_administrator', 'super_administrator')
)
on conflict do nothing;

do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('content_articles', 'news'),
      ('club_events', 'events'),
      ('club_event_ticket_types', 'events'),
      ('gallery_albums', 'gallery'),
      ('gallery_photos', 'gallery'),
      ('sponsors', 'sponsors'),
      ('social_posts', 'social'),
      ('social_profiles', 'social'),
      ('club_website_settings', 'settings')
    ) as mapped(tbl, module_key)
  loop
    if to_regclass('public.' || item.tbl) is not null then
      execute format('drop policy if exists website_admin on public.%I', item.tbl);
      execute format(
        'create policy website_admin on public.%I for all to authenticated using ((select app_private.has_website_module(%L))) with check ((select app_private.has_website_module(%L)))',
        item.tbl, item.module_key, item.module_key
      );
    end if;
  end loop;
end $$;

drop policy if exists event_orders_website_events on public.club_event_orders;
create policy event_orders_website_events
on public.club_event_orders
for select
to authenticated
using ((select app_private.has_website_module('events')));

drop policy if exists event_order_items_website_events on public.club_event_order_items;
create policy event_order_items_website_events
on public.club_event_order_items
for select
to authenticated
using ((select app_private.has_website_module('events')));

drop policy if exists event_tickets_website_events on public.club_event_tickets;
create policy event_tickets_website_events
on public.club_event_tickets
for select
to authenticated
using ((select app_private.has_website_module('events')));

drop policy if exists event_regs_website_events on public.event_registrations;
create policy event_regs_website_events
on public.event_registrations
for select
to authenticated
using ((select app_private.has_website_module('events')));

-- Role assignment helper must be executable by RLS checks that run as the signed-in user.
-- The function itself still refuses unauthorised callers.
grant execute on function app_private.can_assign_role(uuid) to authenticated, service_role;
grant execute on function app_private.has_permission(text, uuid, uuid) to authenticated, service_role;

create or replace function app_private.can_assign_role(target_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when r.key = 'super_administrator' then app_private.has_permission('*')
    when r.key = 'general_user' then false
    when r.key = 'website_admin' then
      app_private.is_full_website_admin()
      or app_private.has_website_module('users')
      or app_private.has_permission('roles.assign')
      or app_private.has_permission('roles.manage')
    else
      app_private.has_permission('roles.assign')
      or app_private.has_permission('roles.manage')
  end
  from public.roles r
  where r.id = target_role_id
    and r.is_active
    and r.role_kind in ('global', 'technical');
$$;

create or replace function app_private.count_full_website_admins()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct a.user_id)::integer
  from public.user_role_assignments a
  join public.roles r on r.id = a.role_id
  join public.profiles p on p.id = a.user_id
  where p.account_status = 'active'
    and r.is_active
    and a.status = 'active'
    and a.revoked_at is null
    and a.starts_at <= now()
    and (a.ends_at is null or a.ends_at > now())
    and a.team_id is null
    and a.season_id is null
    and (
      r.key in ('club_admin', 'club_administrator', 'super_administrator')
      or (
        r.key = 'website_admin'
        and exists (
          select 1 from public.website_admin_modules m
          where m.user_id = a.user_id and m.module_key = 'users'
        )
      )
    );
$$;

create or replace function public.revoke_user_role(target_assignment_id uuid, revocation_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_row public.user_role_assignments%rowtype;
  role_key text;
  remaining_super_admins int;
  remaining_full integer;
begin
  if auth.uid() is null then raise exception 'You must be signed in'; end if;
  select ura.* into before_row from public.user_role_assignments ura where ura.id = target_assignment_id and ura.status = 'active' for update;
  if not found then raise exception 'Active role assignment not found'; end if;
  select key into role_key from public.roles where id = before_row.role_id;
  if role_key = 'general_user' then raise exception 'General User cannot be removed'; end if;
  if not app_private.can_assign_role(before_row.role_id) then raise exception 'You do not have permission to revoke this role'; end if;
  if before_row.user_id = auth.uid() and not app_private.has_permission('*') then raise exception 'You cannot revoke your own administration access'; end if;
  if coalesce(length(trim(revocation_reason)), 0) < 10 then raise exception 'A clear revocation reason is required'; end if;
  if role_key = 'super_administrator' then
    select count(*) into remaining_super_admins
    from public.user_role_assignments ura
    join public.roles r on r.id = ura.role_id
    where r.key = 'super_administrator' and ura.status = 'active' and ura.revoked_at is null and ura.id <> target_assignment_id;
    if remaining_super_admins < 1 then raise exception 'Cannot remove the final active Super Administrator'; end if;
  end if;
  if role_key in ('club_admin', 'club_administrator', 'super_administrator', 'website_admin') then
    remaining_full := app_private.count_full_website_admins();
    if remaining_full <= 1 and exists (
      select 1
      from public.user_role_assignments a
      join public.roles r on r.id = a.role_id
      join public.profiles p on p.id = a.user_id
      where a.id = target_assignment_id
        and p.account_status = 'active'
        and (
          r.key in ('club_admin', 'club_administrator', 'super_administrator')
          or exists (
            select 1 from public.website_admin_modules m
            where m.user_id = before_row.user_id and m.module_key = 'users'
          )
        )
    ) then
      raise exception 'Cannot remove the last full administrator';
    end if;
  end if;
  update public.user_role_assignments
  set status = 'revoked', revoked_by = auth.uid(), revoked_at = now(), reason = trim(revocation_reason), updated_at = now()
  where id = target_assignment_id;
  perform app_private.write_audit_log('role_assignment.revoked', 'user_role_assignment', target_assignment_id, to_jsonb(before_row), null, trim(revocation_reason));
end;
$$;

create or replace function public.generate_admin_slug(target_kind text, target_title text, current_id uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  base text;
  candidate text;
  suffix integer := 1;
  conflict_found boolean;
  target_table text;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  case target_kind
    when 'news' then
      target_table := 'content_articles';
      if not (app_private.has_website_module('news') or app_private.has_permission('content.manage')) then
        raise exception 'Not authorised';
      end if;
    when 'coaching_resource' then
      target_table := 'coaching_resources';
      if not app_private.has_permission('coaching_resources.manage') then
        raise exception 'Not authorised';
      end if;
    else
      raise exception 'Unsupported slug target';
  end case;
  base := app_private.slugify(target_title);
  if base is null then base := 'item'; end if;
  base := left(base, 130);
  candidate := base;
  loop
    execute format('select exists(select 1 from public.%I where slug=$1 and ($2 is null or id<>$2))', target_table)
      into conflict_found using candidate, current_id;
    exit when not conflict_found;
    suffix := suffix + 1;
    candidate := left(base, 130 - length(suffix::text) - 1) || '-' || suffix;
  end loop;
  return candidate;
end;
$$;

create or replace function public.reorder_admin_items(target_kind text, target_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  changed integer := 0;
  supplied integer;
  distinct_count integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  supplied := coalesce(array_length(target_ids, 1), 0);
  select count(distinct item_id) into distinct_count from unnest(coalesce(target_ids, '{}'::uuid[])) as listed(item_id);
  if supplied = 0 or supplied <> distinct_count or supplied > 500 then raise exception 'Invalid reorder list'; end if;
  case target_kind
    when 'canteen_categories' then
      if not app_private.has_permission('canteen.manage') then raise exception 'Not authorised'; end if;
    when 'social_posts' then
      if not (app_private.has_website_module('social') or app_private.has_permission('social_posts.manage')) then
        raise exception 'Not authorised';
      end if;
    when 'coaching_resources' then
      if not app_private.has_permission('coaching_resources.manage') then raise exception 'Not authorised'; end if;
    else
      raise exception 'Unsupported reorder target';
  end case;
  if target_kind = 'canteen_categories' then
    with desired as (select item_id id, item_position::int * 10 position from unnest(target_ids) with ordinality as listed(item_id, item_position)),
    updated as (
      update public.canteen_categories t set display_order = d.position, updated_at = now()
      from desired d where t.id = d.id and t.display_order <> d.position returning 1
    )
    select count(*) into changed from updated;
  elsif target_kind = 'social_posts' then
    with desired as (select item_id id, item_position::int * 10 position from unnest(target_ids) with ordinality as listed(item_id, item_position)),
    updated as (
      update public.social_posts t set sort_order = d.position, updated_at = now(), updated_by = actor
      from desired d where t.id = d.id and t.sort_order <> d.position returning 1
    )
    select count(*) into changed from updated;
  else
    with desired as (select item_id id, item_position::int * 10 position from unnest(target_ids) with ordinality as listed(item_id, item_position)),
    updated as (
      update public.coaching_resources t set sort_order = d.position, updated_at = now()
      from desired d where t.id = d.id and t.sort_order <> d.position returning 1
    )
    select count(*) into changed from updated;
  end if;
  perform app_private.write_audit_log(target_kind || '.reordered', target_kind, null, null, jsonb_build_object('ids', target_ids, 'changed', changed), 'Admin reorder');
  return changed;
end;
$$;

create or replace function public.redeem_event_ticket(redemption_code text)
returns table(ticket_id uuid, result text, event_title text, ticket_type text, redeemed_at timestamptz)
language plpgsql
security definer
set search_path = public, app_private, extensions
as $$
declare t public.club_event_tickets%rowtype;
begin
  if auth.uid() is null or not (
    app_private.has_website_module('events')
    or app_private.has_permission('events.tickets.redeem')
  ) then
    raise exception 'Not authorised to redeem event tickets';
  end if;
  select et.* into t from public.club_event_tickets et join public.voucher_issuances v on v.id = et.voucher_id where v.token_hash = encode(digest(trim(redemption_code), 'sha256'), 'hex') for update of et;
  if not found then raise exception 'Ticket not found'; end if;
  if t.status = 'redeemed' then
    perform app_private.write_audit_log('event.ticket_duplicate_redemption', 'club_event_ticket', t.id, null, null, null);
    return query select t.id, 'already_redeemed', e.title, tt.name, t.redeemed_at from public.club_events e join public.club_event_ticket_types tt on tt.id = t.ticket_type_id where e.id = t.event_id;
    return;
  end if;
  if t.status <> 'valid' then raise exception 'Ticket is not valid'; end if;
  update public.club_event_tickets set status = 'redeemed', redeemed_at = now(), redeemed_by = auth.uid() where id = t.id returning club_event_tickets.redeemed_at into t.redeemed_at;
  update public.voucher_issuances set status = 'claimed', claimed_at = now(), redemption_count = 1 where id = t.voucher_id;
  perform app_private.write_audit_log('event.ticket_redeemed', 'club_event_ticket', t.id, null, jsonb_build_object('redeemed_at', t.redeemed_at), null);
  return query select t.id, 'redeemed', e.title, tt.name, t.redeemed_at from public.club_events e join public.club_event_ticket_types tt on tt.id = t.ticket_type_id where e.id = t.event_id;
end;
$$;

create or replace function public.admin_user_directory(
  search_text text default null,
  page_limit integer default 50,
  page_offset integer default 0,
  target_user_id uuid default null
)
returns table(
  id uuid,
  full_name text,
  preferred_name text,
  email text,
  mobile text,
  account_status text,
  onboarding_completed_at timestamptz,
  created_at timestamptz,
  child_account boolean,
  child_username text,
  total_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  term text := nullif(trim(search_text), '');
begin
  if actor is null or not (
    app_private.has_permission('users.read')
    or app_private.has_website_module('users')
    or app_private.is_full_website_admin()
  ) then
    raise exception 'Not authorised';
  end if;
  if page_limit not between 1 and 100 or page_offset < 0 then
    raise exception 'Invalid pagination';
  end if;
  return query
  select
    p.id,
    p.full_name,
    p.preferred_name,
    case when child.child_user_id is not null then null else u.email::text end,
    p.mobile,
    p.account_status,
    p.onboarding_completed_at,
    p.created_at,
    child.child_user_id is not null,
    child.username,
    count(*) over()
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.managed_child_accounts child on child.child_user_id = p.id
  where (target_user_id is null or p.id = target_user_id)
    and (
      term is null
      or concat_ws(' ', p.full_name, p.preferred_name, u.email, child.username, p.mobile)
        ilike '%' || replace(replace(term, '%', '\%'), '_', '\_') || '%' escape '\'
    )
  order by coalesce(nullif(p.preferred_name, ''), nullif(p.full_name, ''), u.email, child.username), p.id
  limit page_limit offset page_offset;
end;
$$;

create or replace function public.website_admin_access_for_users(target_user_ids uuid[])
returns table(user_id uuid, role_key text, role_name text, modules text[])
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (
    app_private.has_permission('users.read')
    or app_private.has_website_module('users')
    or app_private.is_full_website_admin()
    or (cardinality(target_user_ids) = 1 and target_user_ids[1] = (select auth.uid()))
  ) then
    raise exception 'Not authorised';
  end if;

  return query
  select
    p.id,
    case
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key = 'super_administrator'
      ) then 'super_administrator'
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key in ('club_admin', 'club_administrator')
      ) then 'club_admin'
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key = 'website_admin'
      ) then 'website_admin'
      else null
    end,
    case
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key = 'super_administrator'
      ) then 'Super Admin'
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key in ('club_admin', 'club_administrator')
      ) then 'Club Admin'
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key = 'website_admin'
      ) then 'Website Administrator'
      else 'No website role'
    end,
    case
      when exists (
        select 1 from public.user_role_assignments a
        join public.roles r on r.id = a.role_id
        where a.user_id = p.id and a.status = 'active' and a.revoked_at is null
          and a.team_id is null and a.season_id is null
          and r.key in ('club_admin', 'club_administrator', 'super_administrator')
      ) then array['news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users']
      else coalesce((
        select array_agg(m.module_key order by m.module_key)
        from public.website_admin_modules m
        where m.user_id = p.id
      ), array[]::text[])
    end
  from public.profiles p
  where p.id = any(target_user_ids);
end;
$$;

create or replace function public.set_website_admin_access(
  target_user_id uuid,
  grant_website_admin boolean,
  module_keys text[],
  assignment_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  website_role_id uuid;
  existing_assignment uuid;
  normalised_modules text[];
  actor_modules text[];
  remaining_full integer;
  target_is_full boolean;
  target_has_users boolean;
begin
  if actor is null then
    raise exception 'You must be signed in';
  end if;
  if actor = target_user_id then
    raise exception 'You cannot change your own role access';
  end if;
  if not (
    app_private.is_full_website_admin()
    or app_private.has_website_module('users')
    or app_private.has_permission('roles.assign')
    or app_private.has_permission('roles.manage')
  ) then
    raise exception 'You do not have permission to manage website administrators';
  end if;
  if coalesce(length(trim(assignment_reason)), 0) < 10 then
    raise exception 'A clear assignment reason is required';
  end if;
  if exists (select 1 from public.managed_child_accounts c where c.child_user_id = target_user_id) then
    raise exception 'Child accounts cannot be website administrators';
  end if;

  select exists (
    select 1
    from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    where a.user_id = target_user_id
      and a.status = 'active'
      and a.revoked_at is null
      and a.team_id is null
      and a.season_id is null
      and r.key in ('club_admin', 'club_administrator', 'super_administrator')
  ) into target_is_full;
  if target_is_full then
    raise exception 'Club and Super Admin access is managed outside website module assignment';
  end if;

  select r.id into website_role_id from public.roles r where r.key = 'website_admin' and r.is_active;
  if website_role_id is null then
    raise exception 'Website administrator role is unavailable';
  end if;

  select coalesce(array_agg(distinct key), array[]::text[])
  into normalised_modules
  from unnest(coalesce(module_keys, array[]::text[])) as key
  where key in ('news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users');

  actor_modules := public.get_own_website_modules();
  if not app_private.is_full_website_admin() then
    select coalesce(array_agg(distinct key), array[]::text[])
    into normalised_modules
    from (
      select unnest(normalised_modules) as key
      union
      select m.module_key
      from public.website_admin_modules m
      where m.user_id = target_user_id
        and not (m.module_key = any(actor_modules))
    ) preserved
    where key in ('news', 'events', 'gallery', 'sponsors', 'social', 'settings', 'users');

    if exists (
      select 1 from unnest(normalised_modules) as key
      where key = any(actor_modules) is not true
        and not exists (
          select 1 from public.website_admin_modules m
          where m.user_id = target_user_id and m.module_key = key
        )
    ) then
      raise exception 'You cannot grant a module you do not have';
    end if;
  end if;

  select a.id into existing_assignment
  from public.user_role_assignments a
  where a.user_id = target_user_id
    and a.role_id = website_role_id
    and a.status = 'active'
    and a.revoked_at is null
    and a.team_id is null
    and a.season_id is null
  limit 1;

  select exists (
    select 1 from public.website_admin_modules m
    where m.user_id = target_user_id and m.module_key = 'users'
  ) into target_has_users;

  remaining_full := app_private.count_full_website_admins();
  if remaining_full <= 1 and target_has_users and (
    not grant_website_admin or not ('users' = any(normalised_modules))
  ) then
    raise exception 'Cannot remove the last full administrator';
  end if;

  if grant_website_admin then
    if existing_assignment is null then
      if not app_private.can_assign_role(website_role_id) then
        raise exception 'You do not have permission to assign this role';
      end if;
      insert into public.user_role_assignments (user_id, role_id, status, reason, assigned_by)
      values (target_user_id, website_role_id, 'active', trim(assignment_reason), actor);
    end if;
    delete from public.website_admin_modules where user_id = target_user_id;
    insert into public.website_admin_modules (user_id, module_key, granted_by)
    select target_user_id, key, actor from unnest(normalised_modules) as key;
  else
    if existing_assignment is not null then
      if not app_private.can_assign_role(website_role_id) then
        raise exception 'You do not have permission to revoke this role';
      end if;
      update public.user_role_assignments
      set status = 'revoked', revoked_by = actor, revoked_at = now(), reason = trim(assignment_reason), updated_at = now()
      where id = existing_assignment;
    end if;
    delete from public.website_admin_modules where user_id = target_user_id;
  end if;

  perform app_private.write_audit_log(
    'website_admin.access_updated',
    'user_role_assignment',
    target_user_id,
    null,
    jsonb_build_object('website_admin', grant_website_admin, 'modules', normalised_modules),
    trim(assignment_reason)
  );
end;
$$;

create or replace function public.set_website_account_status(
  target_user_id uuid,
  target_status text,
  change_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  remaining_full integer;
begin
  if actor is null then
    raise exception 'You must be signed in';
  end if;
  if actor = target_user_id then
    raise exception 'You cannot change your own account status';
  end if;
  if target_status not in ('active', 'suspended') then
    raise exception 'Invalid account status';
  end if;
  if coalesce(length(trim(change_reason)), 0) < 10 then
    raise exception 'A clear reason is required';
  end if;
  if not (
    app_private.is_full_website_admin()
    or app_private.has_website_module('users')
    or app_private.has_permission('users.manage')
  ) then
    raise exception 'You do not have permission to update account status';
  end if;
  if not app_private.is_full_website_admin() and exists (
    select 1 from public.user_role_assignments a
    join public.roles r on r.id = a.role_id
    where a.user_id = target_user_id and a.status = 'active' and a.revoked_at is null
      and r.key in ('club_admin', 'club_administrator', 'super_administrator')
  ) then
    raise exception 'Only a full administrator can change a Club or Super Admin account';
  end if;
  if target_status = 'suspended' then
    remaining_full := app_private.count_full_website_admins();
    if remaining_full <= 1 and exists (
      select 1
      from public.user_role_assignments a
      join public.roles r on r.id = a.role_id
      join public.profiles p on p.id = a.user_id
      where a.user_id = target_user_id
        and p.account_status = 'active'
        and a.status = 'active'
        and a.revoked_at is null
        and (
          r.key in ('club_admin', 'club_administrator', 'super_administrator')
          or exists (
            select 1 from public.website_admin_modules m
            where m.user_id = target_user_id and m.module_key = 'users'
          )
        )
    ) then
      raise exception 'Cannot deactivate the last full administrator';
    end if;
  end if;

  update public.profiles
  set account_status = target_status, updated_at = now()
  where id = target_user_id;

  perform app_private.write_audit_log(
    'admin_account.status_updated',
    'profiles',
    target_user_id,
    null,
    jsonb_build_object('account_status', target_status),
    trim(change_reason)
  );
end;
$$;

revoke all on function public.website_admin_access_for_users(uuid[]) from public, anon;
revoke all on function public.set_website_admin_access(uuid, boolean, text[], text) from public, anon;
revoke all on function public.set_website_account_status(uuid, text, text) from public, anon;
revoke all on function public.revoke_user_role(uuid, text) from public, anon;
grant execute on function public.admin_user_directory(text, integer, integer, uuid) to authenticated, service_role;
grant execute on function public.website_admin_access_for_users(uuid[]) to authenticated, service_role;
grant execute on function public.set_website_admin_access(uuid, boolean, text[], text) to authenticated, service_role;
grant execute on function public.set_website_account_status(uuid, text, text) to authenticated, service_role;
grant execute on function public.revoke_user_role(uuid, text) to authenticated, service_role;
grant execute on function public.generate_admin_slug(text, text, uuid) to authenticated, service_role;
grant execute on function public.reorder_admin_items(text, uuid[]) to authenticated, service_role;
grant execute on function public.redeem_event_ticket(text) to authenticated, service_role;

drop policy if exists profiles_read_website_user_managers on public.profiles;
create policy profiles_read_website_user_managers
on public.profiles
for select
to authenticated
using (
  app_private.has_website_module('users')
  or app_private.is_full_website_admin()
);

-- Keep self-service profile updates limited to the signed-in user.
-- Account status changes go through set_website_account_status.
drop policy if exists profiles_update_self_or_admin on public.profiles;
create policy profiles_update_self_or_admin
on public.profiles
for update
to authenticated
using (
  id = (select auth.uid())
  or app_private.has_permission('users.manage')
)
with check (
  id = (select auth.uid())
  or app_private.has_permission('users.manage')
);

notify pgrst, 'reload schema';

commit;
